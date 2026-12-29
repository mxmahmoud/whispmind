import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, MemoryRouter, Route, Routes, useLocation, useNavigate, type NavigateFunction } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOCALES, setLocaleResolver, t, type RoutineRefs, type RoutineSummary } from "@whispmind/shared";
import { FakeDocument, FakeNode, press, propsOf } from "./fakeDom";
import { settled } from "./settled";

// The routines home drawn for real into a page that is just enough for React, with a history and a server that are
// stand-ins.

const { server, seen } = vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return {
    server: {
      role: "member",
      offers: { ai: true, web: true, weather: true },
      asked: [] as { path: string; method: string; body?: unknown }[],
      lists: {} as Record<string, unknown>,
      refuse: {} as Record<string, [number, string, string]>,
      /** A request for one of these paths is answered only once it is resolved: it is on its way. */
      held: {} as Record<string, Promise<void>>,
      questions: [] as string[],
      /** The answers to them, in order; "yes" when none is left. */
      answers: [] as (boolean | Promise<boolean>)[],
    },
    /** What the editor was opened with, latest last. */
    seen: [] as { id: string; starter?: string; databaseId?: string }[],
  };
});

vi.mock("../src/lib/api", async (original) => {
  const real = await original<typeof import("../src/lib/api")>();
  return {
    ...real,
    api: async (path: string, init: { method?: string; body?: unknown } = {}) => {
      server.asked.push({ path, method: init.method ?? "GET", body: init.body });
      const refused = server.refuse[path];
      if (refused) throw new real.ApiError(...refused);
      await server.held[path];
      const usage = { open: 0, openMax: 1, usedDay: 0, perDay: 10, usedHour: 0, perHour: 5 };
      if (path === "/ai/info") return { available: server.offers.ai, automations: server.offers.ai, web: server.offers.web, budget: null, usage };
      if (path === "/buttons/webhook-policy") return { weather: server.offers.weather };
      if (path === "/databases") return { databases: [] };
      if (path.startsWith("/automations/")) return server.lists[path] ?? {};
      return server.lists[path] ?? { routines: [], refs: { pages: {}, views: {}, people: {} }, nextCursor: null };
    },
  };
});
vi.mock("../src/lib/session", () => ({
  useSession: () => ({ user: { id: "u1", name: "Alex", role: server.role }, needsSetup: false, loading: false }),
  useComingBack: () => {},
}));
vi.mock("../src/lib/confirm", async (original) => ({
  ...(await original<object>()),
  askConfirm: (message: string) => {
    server.questions.push(message);
    return Promise.resolve(server.answers.shift() ?? true);
  },
}));
vi.mock("../src/routines/RoutineEditor", async (original) => {
  const { RoutineEditor } = await original<typeof import("../src/routines/RoutineEditor")>();
  return {
    RoutineEditor: (props: Parameters<typeof RoutineEditor>[0]) => {
      seen.push(props);
      return <RoutineEditor {...props} />;
    },
  };
});

// Only the routes of the app are of interest here, not what its other pages hold.
vi.mock("../src/components/AppShell", async () => {
  const { Outlet } = await import("react-router-dom");
  return { AppShell: () => <Outlet /> };
});
vi.mock("../src/pages/SetupPage", () => ({ SetupPage: () => null }));
vi.mock("../src/pages/PasswordPages", () => ({ ForgotPasswordPage: () => null, ResetPasswordPage: () => null }));
vi.mock("../src/pages/LoginPage", () => ({ LoginPage: () => null }));
vi.mock("../src/pages/InvitePage", () => ({ InvitePage: () => null }));
vi.mock("../src/pages/HomePage", () => ({ HomePage: () => null, GuestHomePage: () => null }));
vi.mock("../src/pages/AdminPage", () => ({ AdminPage: () => null }));
vi.mock("../src/pages/SetupAssistant", () => ({ SetupAssistantPage: () => null }));
vi.mock("../src/pages/PagePage", () => ({ PagePage: () => null }));
vi.mock("../src/pages/WorkspacePage", () => ({ WorkspacePage: () => null }));
vi.mock("../src/pages/TrashPage", () => ({ TrashPage: () => null }));
vi.mock("../src/pages/RemindersPage", () => ({ RemindersPage: () => null }));
vi.mock("../src/components/QuickCapture", () => ({ CapturePage: () => null }));
vi.mock("../src/pages/PublicPage", () => ({ PublicPage: () => null }));
vi.mock("../src/lib/site", () => ({ domainSiteToken: () => null }));
vi.mock("../src/pages/AccountPage", () => ({ AccountPage: () => null }));
vi.mock("../src/pages/OauthAuthorizePage", () => ({ OauthAuthorizePage: () => null }));
vi.mock("../src/pages/PublicFormPage", () => ({ PublicFormPage: () => null }));
vi.mock("../src/pages/DatabaseFormPage", () => ({ DatabaseFormPage: () => null }));
vi.mock("../src/pages/LibraryPage", () => ({ LibraryPage: () => null }));
vi.mock("../src/pages/SyncPage", () => ({ SyncPage: () => null }));
vi.mock("../src/tasks/TasksPage", () => ({ TasksPage: () => null }));

import { goToPage } from "../src/ai/links";
import { App } from "../src/App";
import { leaveFor, watchHistory } from "../src/lib/leaving";
import { groupRoutines, relativeDay, rowState, secondLine } from "../src/routines/listText";
import { MENU_WAIT_MS } from "../src/lib/settledMenu";
import { moreStarters, NewRoutineButton, startersFor } from "../src/routines/NewRoutineChooser";
import { RoutinesList, type OpenRoutine } from "../src/routines/RoutinesList";
import { RoutinesPage } from "../src/routines/RoutinesPage";

// The fake page looks for attributes and tags; an overlay that opens over another also looks for menus by their class.
const matches = FakeNode.prototype.matches;
FakeNode.prototype.matches = function (this: FakeNode, selector: string) {
  return selector
    .split(/,\s*/)
    .some((one) => (one.startsWith(".") ? (this.getAttribute("class") ?? "").split(" ").includes(one.slice(1)) : matches.call(this, one)));
};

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
  pushState(state: unknown, _title: string, href = "") {
    this.entries.splice(this.index + 1, Infinity, { state, href: new URL(href, this.href).href });
    this.index++;
  }
  replaceState(state: unknown, _title: string, href = "") {
    this.entries[this.index] = { state, href: new URL(href, this.href).href };
  }
  go(delta: number) {
    setTimeout(() => {
      if (!this.entries[this.index + delta]) return;
      this.index += delta;
      window.dispatchEvent(new Event("popstate"));
    });
  }
  back() {
    this.go(-1);
  }
}

let doc: FakeDocument;
let history: FakeHistory;
let phone: boolean;
let client: QueryClient;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;

beforeEach(() => {
  doc = new FakeDocument();
  history = new FakeHistory();
  phone = false;
  server.role = "member";
  server.offers = { ai: true, web: true, weather: true };
  server.asked.length = 0;
  server.lists = {};
  server.refuse = {};
  server.held = {};
  server.questions.length = 0;
  server.answers.length = 0;
  seen.length = 0;
  const media = (query: string) => ({
    matches: query.includes("max-width") ? phone : query.includes("reduce") ? true : !phone,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  // A menu measures the button it opens from.
  Object.assign(FakeNode.prototype, { getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal(
    "window",
    Object.defineProperties(Object.assign(new EventTarget(), { document: doc, history, matchMedia: media, innerWidth: 1280, innerHeight: 800 }), {
      location: { get: () => new URL(history.href) },
    }),
  );
  vi.stubGlobal("PopStateEvent", class extends Event {});
  // As the app does as it starts, before there is a router.
  watchHistory();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  // What an overlay does after it is gone still needs the page.
  await settled();
  client.clear();
  vi.unstubAllGlobals();
  // Also when a test failed halfway through the languages.
  setLocaleResolver(() => "en");
});

async function does(fn: () => void) {
  await act(async () => fn());
  await settled();
}

let address = "";
/** Goes to an address of the app, as a link anywhere on the page does. */
let follow: NavigateFunction;
function Where() {
  const { pathname, search } = useLocation();
  address = pathname + search;
  follow = useNavigate();
  return null;
}

/**
 * Draws into the page; what is drawn at the end of the page (menus, overlays) is found too. With `browser`, the router
 * is the app's own kind, on the stand-in history, and `at` doesn't count.
 */
async function draw(node: ReactNode, at = "/routines", browser = false) {
  const { createRoot } = await import("react-dom/client");
  const box = doc.body.appendChild(doc.createElement("div"));
  root = createRoot(box as unknown as Element);
  const inside = (
    <>
      {node}
      <Where />
    </>
  );
  await does(() =>
    root!.render(
      <QueryClientProvider client={client}>
        {browser ? <BrowserRouter window={window}>{inside}</BrowserRouter> : <MemoryRouter initialEntries={[at]}>{inside}</MemoryRouter>}
      </QueryClientProvider>,
    ),
  );
  const all = (selector: string) => doc.body.querySelectorAll(selector);
  const one = (selector: string) => {
    const found = all(selector)[0];
    if (!found) throw new Error(`there is no ${selector}`);
    return found;
  };
  const rows = () => all("[data-routine]").map((row) => row.getAttribute("data-routine"));
  return { all, one, rows, text: () => doc.body.textContent };
}

const can = { edit: true, pause: true, turnOn: true, run: true, delete: true };
const none = { edit: false, pause: false, turnOn: false, run: false, delete: false };
function routine(id: string, over: Partial<RoutineSummary> = {}): RoutineSummary {
  return {
    id,
    name: id,
    databaseId: null,
    enabled: true,
    pausedReason: null,
    mine: true,
    ownerName: "Alex",
    trigger: { type: "schedule" },
    nextRunAt: null,
    lastRun: null,
    holds: 0,
    can,
    reduced: false,
    usesAi: false,
    usesWeather: false,
    ...over,
  };
}
const ran = (over: Partial<NonNullable<RoutineSummary["lastRun"]>> = {}) => ({
  id: "run1",
  at: new Date().toISOString(),
  status: "ok" as const,
  reason: null,
  outcome: null,
  ...over,
});
const refs: RoutineRefs = { pages: { db1: { title: "Appointments", icon: null, kind: "database" } }, views: {}, people: {} };
const listOf = (routines: RoutineSummary[], nextCursor: string | null = null) => ({ routines, refs, nextCursor });

const list = (databaseId?: string, onOpen: OpenRoutine = () => {}) => <RoutinesList databaseId={databaseId} onOpen={onOpen} />;

describe("what a row says", () => {
  it("is paused before waiting, waiting before failed, and failed before anything else", () => {
    const failed = ran({ status: "error" });
    expect(rowState(routine("a", { pausedReason: "errors", enabled: false, holds: 1, lastRun: failed }))).toBe("paused");
    expect(rowState(routine("a", { holds: 1, lastRun: failed }))).toBe("held");
    expect(rowState(routine("a", { lastRun: failed, enabled: false }))).toBe("failed");
    expect(rowState(routine("a", { lastRun: ran({ status: "skipped", reason: "missed" }) }))).toBe("missed");
    expect(rowState(routine("a", { lastRun: ran({ status: "skipped", reason: "conditions" }) }))).toBe("on");
    expect(rowState(routine("a", { trigger: { type: "manual" }, enabled: false }))).toBe("manual");
    expect(rowState(routine("a", { enabled: false }))).toBe("off");
    expect(rowState(routine("a"))).toBe("on");
  });

  it("is without AI only where it would run otherwise and nothing went wrong with it", () => {
    const failed = ran({ status: "error" });
    expect(rowState(routine("a"), true)).toBe("aiOff");
    expect(rowState(routine("a", { trigger: { type: "manual" }, enabled: false }), true)).toBe("aiOff");
    expect(rowState(routine("a", { enabled: false }), true)).toBe("off");
    expect(rowState(routine("a", { holds: 1 }), true)).toBe("held");
    expect(rowState(routine("a", { lastRun: failed }), true)).toBe("failed");
  });

  it("is without the weather in the same way, after AI where both are off", () => {
    expect(rowState(routine("a"), false, true)).toBe("weatherOff");
    expect(rowState(routine("a", { trigger: { type: "manual" }, enabled: false }), false, true)).toBe("weatherOff");
    expect(rowState(routine("a"), true, true)).toBe("aiOff");
    expect(rowState(routine("a", { enabled: false }), false, true)).toBe("off");
    expect(rowState(routine("a", { lastRun: ran({ status: "error" }) }), false, true)).toBe("failed");
  });

  it("groups what needs a look and sorts both groups by name", () => {
    const { attention, others } = groupRoutines([
      routine("Water plants"),
      routine("backup", { holds: 1 }),
      routine("Archive", { enabled: false }),
      routine("Report", { lastRun: ran({ status: "error" }) }),
      routine("Alarm", { pausedReason: "errors", enabled: false }),
      routine("Rent", { lastRun: ran({ status: "skipped", reason: "missed" }) }),
    ]);
    expect(attention.map((r) => r.id)).toEqual(["Alarm", "backup", "Rent", "Report"]);
    expect(others.map((r) => r.id)).toEqual(["Archive", "Water plants"]);
  });

  it("puts a day as today, yesterday, the weekday within a week, and a date before that", () => {
    const now = new Date(2026, 11, 22, 12, 0);
    const day = (d: number, m = 11, y = 2026) => relativeDay(new Date(y, m, d, 23, 0).toISOString(), now);
    expect(day(22)).toBe("today");
    // A clock a little ahead must not say "tomorrow".
    expect(day(23)).toBe("today");
    expect(day(21)).toBe("yesterday");
    expect(day(19)).toBe(t("routine.list.onDay", { day: "Saturday" }));
    expect(day(1)).toBe("Dec 1");
    expect(day(1, 11, 2025)).toBe("Dec 1, 2025");
  });

  it("names the database on the home page only, whom it runs as, and the last run in counts", () => {
    const r = routine("a", {
      databaseId: "db1",
      mine: false,
      ownerName: "Sam",
      trigger: { type: "row_added" },
      lastRun: ran({ outcome: { rows: 3, told: 1 } }),
    });
    const last = t("routine.list.last", { result: t("routine.list.rows", { count: 3 }), day: "today" });
    const parts = [t("routine.list.when.row_added"), t("routine.list.runsAs", { name: "Sam" }), last];
    expect(secondLine(r, { refs, inDatabase: false })).toBe(["Appointments", ...parts].join(" · "));
    expect(secondLine(r, { refs, inDatabase: true })).toBe(parts.join(" · "));
    expect(secondLine({ ...r, ownerName: null }, { refs, inDatabase: true })).toContain(t("routine.list.someone"));
  });

  it("still names a database that has no title, and says nothing of one it may not name", () => {
    const untitled: RoutineRefs = { ...refs, pages: { db1: { title: "", icon: null, kind: "database" } } };
    const when = t("routine.list.when.schedule");
    expect(secondLine(routine("a", { databaseId: "db1" }), { refs: untitled, inDatabase: false })).toBe(`${t("common.untitled")} · ${when}`);
    expect(secondLine(routine("a", { databaseId: "gone" }), { refs, inDatabase: false })).toBe(when);
  });

  it("says what a run came to, or that one is at work", () => {
    const line = (over: Partial<RoutineSummary>) => secondLine(routine("a", over), { refs, inDatabase: false });
    const last = (result: string) => t("routine.list.last", { result, day: "today" });
    expect(line({ lastRun: ran({ outcome: { told: 2 } }) })).toContain(last(t("routine.list.told", { count: 2 })));
    expect(line({ lastRun: ran() })).toContain(last(t("routine.list.done")));
    expect(line({ lastRun: ran({ status: "skipped" }) })).toContain(last(t("routine.list.skipped")));
    // Said by the chip beside the name already, but where another one stands there.
    const missed = ran({ status: "skipped", reason: "missed" });
    expect(line({ lastRun: missed })).toBe(t("routine.list.when.schedule"));
    expect(line({ lastRun: missed, holds: 1 })).toContain(last(t("routine.list.missed")));
    expect(line({ lastRun: ran({ status: "held" }) })).toContain(last(t("routine.list.waitingOk")));
    expect(line({ lastRun: ran({ status: "running" }) })).toContain(t("automation.state.running"));
    expect(line({ lastRun: ran({ status: "queued" }) })).not.toContain("last:");
    expect(line({})).toBe(t("routine.list.when.schedule"));
  });

  it("names only the first thing the last run did", () => {
    const line = (outcome: NonNullable<RoutineSummary["lastRun"]>["outcome"]) => secondLine(routine("a", { lastRun: ran({ outcome }) }), { refs, inDatabase: false });
    expect(line({ rows: 3, pages: 1, told: 2 })).toBe("At set times · last: 3 rows added, today");
    expect(line({ pages: 1, appended: 2, updated: 1 })).toBe("At set times · last: 1 page created, today");
    expect(line({ appended: 2, updated: 1 })).toBe("At set times · last: text added to 2 pages, today");
  });

  it("does not say again that a result waits where the chip says it, nor how many", () => {
    const waits = routine("a", { holds: 3, lastRun: ran({ status: "held", outcome: { hold: { proposed: 5, until: "", why: "ask", state: "open" } } }) });
    expect(secondLine(waits, { refs, inDatabase: false })).toBe("At set times");
    // Paused, the chip speaks of that.
    expect(secondLine({ ...waits, pausedReason: "errors" }, { refs, inDatabase: false })).toBe("At set times · last: waiting for an OK, today");
  });

  it("is on a phone when it runs, alone", () => {
    const r = routine("a", { databaseId: "db1", mine: false, ownerName: "Sam", trigger: { type: "row_added" }, lastRun: ran({ outcome: { rows: 3 } }) });
    for (const over of [{}, { lastRun: ran({ status: "running" }) }, { lastRun: ran({ status: "error" }) }])
      expect(secondLine({ ...r, ...over }, { refs, inDatabase: false, phone: true })).toBe(t("routine.list.when.row_added"));
  });

  it("does not say again that the last run failed where the chip says it", () => {
    const failed = ran({ status: "error" });
    const line = (over: Partial<RoutineSummary>) => secondLine(routine("a", { lastRun: failed, ...over }), { refs, inDatabase: false });
    expect(line({})).toBe("At set times");
    expect(line({ pausedReason: "errors", enabled: false })).toBe("At set times");
    // The chip speaks of the result that waits.
    expect(line({ holds: 1 })).toBe("At set times · last: failed, today");
  });
});

describe("the list", () => {
  const some = () => [
    routine("weekly", { name: "Weekly review", holds: 1, lastRun: ran({ status: "held" }) }),
    routine("monthly", { name: "Monthly overview", enabled: false }),
    routine("rain", { name: "Rain", enabled: false, pausedReason: "errors" }),
    routine("backup", { name: "Backup", lastRun: ran({ status: "error" }) }),
    routine("events", { name: "Events" }),
  ];

  it("shows what needs a look first, each state's chip, and greys what is off", async () => {
    server.lists["/automations"] = listOf(some());
    const page = await draw(list());
    expect(page.all("[data-routines-list]")).toHaveLength(1);
    expect(page.rows()).toEqual(["backup", "rain", "weekly", "events", "monthly"]);
    expect(page.all("h2").map((h) => h.textContent)).toEqual([t("routine.list.attention"), t("routine.list.all")]);
    const state = (id: string) => page.one(`[data-routine='${id}']`).getAttribute("data-routine-state");
    expect(["backup", "rain", "weekly", "events", "monthly"].map(state)).toEqual(["failed", "paused", "held", "on", "off"]);
    const chip = (id: string) => page.one(`[data-routine='${id}']`).querySelectorAll("[data-tone]").map((c) => c.textContent);
    expect(["backup", "rain", "weekly", "events", "monthly"].map(chip)).toEqual([
      [t("routine.state.failed")],
      [t("routine.state.paused")],
      [t("routine.state.held")],
      [],
      [t("routine.state.off")],
    ]);
    // Only the name is greyed: its second line and its chip stay as easy to read as the others.
    const opener = (id: string) => page.one(`[data-routine='${id}']`).querySelectorAll("button")[0]!;
    const greyed = (id: string) => opener(id).querySelectorAll("span")[1]!.getAttribute("class")!.includes("text-neutral-500");
    expect(["rain", "events", "monthly"].map(greyed)).toEqual([false, false, true]);
    expect(opener("monthly").getAttribute("class")).not.toContain("opacity");
  });

  it("says on the chip of a paused routine why it was paused", async () => {
    server.lists["/automations"] = listOf([
      routine("rain", { name: "Rain", enabled: false, pausedReason: "errors" }),
      routine("due", { name: "Due", enabled: false, pausedReason: "column" }),
    ]);
    const page = await draw(list());
    // Both need a look, whatever the reason.
    expect(page.rows()).toEqual(["due", "rain"]);
    expect(page.all("h2").map((h) => h.textContent)).toEqual([t("routine.list.attention")]);
    const chip = (id: string) => page.one(`[data-routine='${id}']`).querySelectorAll("[data-tone]").map((c) => [c.getAttribute("data-tone"), c.textContent]);
    expect(chip("rain")).toEqual([["red", "Paused after errors"]]);
    expect(chip("due")).toEqual([["red", "Paused: a column changed"]]);
  });

  it("keeps the chip beside the name, in a word or two on a phone in every language", async () => {
    phone = true;
    const words = {
      en: ["Failed", "Paused", "Your OK", "Off"],
      de: ["Fehlgeschlagen", "Pausiert", "Dein OK", "Aus"],
      fr: ["Échec", "En pause", "À valider", "Désactivée"],
      es: ["Con error", "En pausa", "Por confirmar", "Desactivada"],
      it: ["Non riuscita", "In pausa", "Il tuo OK", "Disattivata"],
      tr: ["Başarısız oldu", "Duraklatıldı", "Onayınız", "Kapalı"],
      ar: ["فشل", "متوقف مؤقتًا", "موافقتك", "غير مفعّل"],
    };
    for (const locale of LOCALES) {
      setLocaleResolver(() => locale);
      server.lists["/automations"] = listOf(some());
      const page = await draw(list());
      const chips = ["backup", "rain", "weekly", "monthly"].map((id) => page.one(`[data-routine='${id}']`).querySelectorAll("[data-tone]")[0]!);
      expect([locale, chips.map((c) => c.textContent)]).toEqual([locale, words[locale]]);
      for (const chip of chips) {
        const line = chip.parentNode as FakeNode;
        expect(line.getAttribute("class")).not.toContain("wrap");
        expect(line.children[0]!.getAttribute("class")).toContain("truncate");
      }
      await act(async () => root!.unmount());
      client.clear();
    }
    setLocaleResolver(() => "en");
  });

  describe("where the weather is off", () => {
    const chip = (page: Awaited<ReturnType<typeof draw>>, id: string) => page.one(`[data-routine='${id}']`).querySelectorAll("[data-tone]").map((c) => [c.getAttribute("data-tone"), c.textContent]);
    const skipped = ran({ status: "skipped", reason: "weather_unavailable" });
    beforeEach(() => {
      server.offers.weather = false;
      server.lists["/automations"] = listOf([
        routine("umbrella", { usesWeather: true }),
        routine("theirs", { mine: false, reduced: true, can: none, usesWeather: true }),
        routine("off", { enabled: false, usesWeather: true }),
        // Its condition was taken out since that run.
        routine("bins", { lastRun: skipped }),
      ]);
    });

    it.each([false, true])("a routine that waits for a forecast says so in grey (phone: %s) before it was ever opened or run, and no routine is asked for", async (small) => {
      phone = small;
      const page = await draw(list());
      expect(chip(page, "umbrella")).toEqual([["neutral", t("routine.state.weatherOff")]]);
      expect(chip(page, "theirs")).toEqual([["neutral", t("routine.state.weatherOff")]]);
      expect(chip(page, "off")).toEqual([["neutral", t("routine.state.off")]]);
      expect(chip(page, "bins")).toEqual([]);
      expect(server.asked.map((a) => a.path).filter((path) => path.startsWith("/automations/"))).toEqual([]);
    });

    it.each([
      ["the weather is on", () => void (server.offers.weather = true)],
      ["the server did not say", () => void (server.refuse["/buttons/webhook-policy"] = [500, "internal", "Down"])],
    ])("nothing is said while %s", async (_what, arrange) => {
      arrange();
      expect(chip(await draw(list()), "umbrella")).toEqual([]);
    });
  });

  it("has no headings while nothing needs a look", async () => {
    server.lists["/automations"] = listOf([routine("Events")]);
    const page = await draw(list());
    expect(page.all("h2")).toHaveLength(0);
  });

  it("opens a routine when its row is pressed", async () => {
    server.lists["/automations"] = listOf([routine("events")]);
    const open = vi.fn();
    const page = await draw(list(undefined, open));
    await does(() => press(page.one("[data-routine='events']").querySelectorAll("button")[0]));
    expect(open).toHaveBeenCalledWith("events");
  });

  it("opens the history of one that waits for an OK, and the settings of any other", async () => {
    server.lists["/automations"] = listOf(some());
    const page = await draw(<RoutinesPage />);
    for (const [id, at] of [
      ["weekly", "/routines/weekly?tab=history"],
      ["backup", "/routines/backup"],
    ] as const) {
      await does(() => press(page.one(`[data-routine='${id}']`).querySelectorAll("button")[0]));
      expect(address).toBe(at);
    }
  });

  it("draws the second line of a phone without what the last run did", async () => {
    const lines = async () => {
      server.lists["/automations"] = listOf([routine("events", { lastRun: ran({ outcome: { rows: 2 } }) })]);
      const page = await draw(list());
      const text = page.one("[data-routine='events']").querySelectorAll("button")[0]!.children.at(-1)!.textContent;
      await act(async () => root!.unmount());
      client.clear();
      return text;
    };
    expect(await lines()).toBe("At set times · last: 2 rows added, today");
    phone = true;
    expect(await lines()).toBe("At set times");
  });

  describe("where AI is off", () => {
    const chip = (page: Awaited<ReturnType<typeof draw>>, id: string) => page.one(`[data-routine='${id}']`).querySelectorAll("[data-tone]").map((c) => [c.getAttribute("data-tone"), c.textContent]);
    const askedFor = () => server.asked.map((a) => a.path).filter((path) => path.startsWith("/automations/"));
    beforeEach(() => {
      server.lists["/automations"] = listOf([
        routine("digest", { usesAi: true }),
        routine("bins"),
        routine("off", { enabled: false, usesAi: true }),
        routine("theirs", { mine: false, reduced: true, can: none, usesAi: true }),
        routine("theirBins", { mine: false, reduced: true, can: none }),
      ]);
    });

    it.each([
      [false, "AI is off"],
      [true, "AI is off"],
    ])("a routine with AI says so in grey (phone: %s), someone else's too, and no routine is asked for", async (small, text) => {
      phone = small;
      server.offers.ai = false;
      const page = await draw(list());
      expect(chip(page, "digest")).toEqual([["neutral", text]]);
      expect(chip(page, "theirs")).toEqual([["neutral", text]]);
      expect(chip(page, "bins")).toEqual([]);
      expect(chip(page, "theirBins")).toEqual([]);
      expect(chip(page, "off")).toEqual([["neutral", t("routine.state.off")]]);
      expect(askedFor()).toEqual([]);
    });

    it.each([
      ["AI is on", () => {}],
      ["the server did not say", () => void (server.refuse["/ai/info"] = [500, "internal", "Down"])],
    ])("nothing is said while %s", async (_what, arrange) => {
      arrange();
      const page = await draw(list());
      expect(page.all("[data-tone]").map((c) => c.textContent)).toEqual([t("routine.state.off")]);
    });
  });

  it("asks for the database's list, says whom someone else's runs as and draws no switch without the right", async () => {
    server.lists["/automations?database=db1"] = listOf([
      routine("theirs", { databaseId: "db1", mine: false, ownerName: "Sam", can: none }),
      routine("pausable", { databaseId: "db1", mine: false, ownerName: "Sam", can: { ...none, pause: true } }),
    ]);
    const page = await draw(list("db1"));
    expect(server.asked.map((a) => a.path)).toContain("/automations?database=db1");
    expect(page.one("[data-routine='theirs']").textContent).toContain(t("routine.list.runsAs", { name: "Sam" }));
    expect(page.one("[data-routine='theirs']").textContent).not.toContain("Appointments");
    expect(page.one("[data-routine='theirs']").querySelectorAll("[data-routine-switch]")).toHaveLength(0);
    expect(page.one("[data-routine='pausable']").querySelectorAll("[data-routine-switch]")).toHaveLength(1);
  });

  it("has Run now in place of the switch for one only by hand, which calls the run route", async () => {
    server.lists["/automations"] = listOf([
      routine("hand", { trigger: { type: "manual" } }),
      routine("locked", { trigger: { type: "manual" }, mine: false, can: none }),
    ]);
    const page = await draw(list());
    expect(page.all("[data-routine-switch]")).toHaveLength(0);
    expect(page.one("[data-routine='hand']").querySelectorAll("[data-routine-run-now]")).toHaveLength(1);
    expect(page.one("[data-routine='locked']").querySelectorAll("[data-routine-run-now]")).toHaveLength(0);
    const button = page.one("[data-routine-run-now]");
    expect(button.getAttribute("aria-label")).toBe(t("automation.runNow"));
    await does(() => press(button));
    expect(server.asked).toContainEqual({ path: "/automations/hand/run", method: "POST", body: {} });
    // The lists are read again, to show the run.
    expect(server.asked.filter((a) => a.path === "/automations")).toHaveLength(2);
  });

  it("keeps Run now resting and asks again every few seconds while a run is on its way", async () => {
    server.lists["/automations"] = listOf([routine("hand", { trigger: { type: "manual" }, lastRun: ran({ status: "running" }) })]);
    const page = await draw(list());
    expect(page.one("[data-routine-run-now]").hasAttribute("disabled")).toBe(true);
    expect(page.one("[data-routine='hand']").textContent).toContain(t("automation.state.running"));
    const query = client.getQueryCache().find({ queryKey: ["routines"] })!;
    const interval = query.observers[0]!.options.refetchInterval as (q: typeof query) => number | false;
    expect(interval(query)).toBe(5000);
    await act(async () => void client.setQueryData(["routines"], { pages: [listOf([routine("hand")])], pageParams: [null] }));
    expect(interval(query)).toBe(false);
  });

  it("turns a routine off through the enabled route", async () => {
    server.lists["/automations"] = listOf([routine("events")]);
    const page = await draw(list());
    await does(() => press(page.one("[role='switch']")));
    expect(server.asked).toContainEqual({ path: "/automations/events/enabled", method: "POST", body: { enabled: false } });
  });

  it("shows the server's refusal as text", async () => {
    server.lists["/automations"] = listOf([routine("events", { enabled: false })]);
    server.refuse["/automations/events/enabled"] = [409, "not_owner", "Only its owner can turn it on."];
    const page = await draw(list());
    await does(() => press(page.one("[role='switch']")));
    expect(page.one("[role='alert']").textContent).toBe("Only its owner can turn it on.");
    expect(page.rows()).toEqual(["events"]);
  });

  it("opens a routine instead of turning on one the caller may only pause", async () => {
    server.lists["/automations"] = listOf([routine("theirs", { enabled: false, mine: false, can: { ...none, pause: true } })]);
    const open = vi.fn();
    const page = await draw(list(undefined, open));
    await does(() => press(page.one("[role='switch']")));
    expect(open).toHaveBeenCalledWith("theirs");
    expect(server.asked.filter((a) => a.method === "POST")).toHaveLength(0);
  });

  const showMore = (page: Awaited<ReturnType<typeof draw>>) => page.all("button").find((b) => b.textContent === t("routine.list.showMore"));
  const pagesAsked = () => server.asked.map((a) => a.path).filter((path) => path.startsWith("/automations"));

  it("reads the second page at once, so that what needs a look there is not hidden", async () => {
    server.lists["/automations"] = listOf([routine("a")], "next one");
    server.lists["/automations?cursor=next+one"] = listOf([routine("z", { pausedReason: "errors", enabled: false })]);
    const page = await draw(list());
    await settled();
    expect(page.rows()).toEqual(["z", "a"]);
    expect(page.all("h2")[0]!.textContent).toBe(t("routine.list.attention"));
    expect(showMore(page)).toBeUndefined();
  });

  it("loads the pages after those from the cursor, when asked", async () => {
    server.lists["/automations"] = listOf([routine("a")], "next one");
    server.lists["/automations?cursor=next+one"] = listOf([routine("b")], "third");
    server.lists["/automations?cursor=third"] = listOf([routine("c")]);
    const page = await draw(list());
    await settled();
    expect(page.rows()).toEqual(["a", "b"]);
    expect(pagesAsked()).toHaveLength(2);
    await does(() => press(showMore(page)));
    expect(page.rows()).toEqual(["a", "b", "c"]);
    expect(showMore(page)).toBeUndefined();
  });

  it("does not keep asking for a second page that fails, and offers it again", async () => {
    server.lists["/automations"] = listOf([routine("a")], "next");
    server.refuse["/automations?cursor=next"] = [500, "internal", "Something broke."];
    const page = await draw(list());
    await settled();
    await settled();
    expect(pagesAsked()).toEqual(["/automations", "/automations?cursor=next"]);
    expect(page.rows()).toEqual(["a"]);
    expect(page.text()).toContain("Something broke.");
    delete server.refuse["/automations?cursor=next"];
    server.lists["/automations?cursor=next"] = listOf([routine("b")]);
    await does(() => press(showMore(page)));
    expect(page.rows()).toEqual(["a", "b"]);
  });

  it("shows why it could not be read", async () => {
    server.refuse["/automations"] = [403, "forbidden", "Not for you."];
    const page = await draw(list());
    expect(page.text()).toBe("Not for you.");
  });
});

describe("the ways to begin", () => {
  const shown = (page: Awaited<ReturnType<typeof draw>>) => page.all("[data-routine-starter]").map((b) => b.getAttribute("data-routine-starter"));
  const everything = ["times", "remind", "added", "weekly", "rain", "web", "summary"];

  it("are only those that need nothing while the server has not said what it offers", () => {
    expect(startersFor(undefined, false).missing).toEqual([]);
    expect(startersFor(undefined, false).starters.map((s) => s.id)).toEqual(["times", "remind", "added", "weekly"]);
    expect(startersFor({ ai: true, web: false, weather: false }, false).starters.map((s) => s.id)).toEqual([
      "times",
      "remind",
      "added",
      "weekly",
      "summary",
    ]);
  });

  it("stand in place of an empty list: seven where the server allows all, and nothing about hidden ones", async () => {
    const open = vi.fn();
    const page = await draw(list(undefined, open));
    expect(page.all("[data-routine-chooser]")).toHaveLength(1);
    expect(page.text()).toContain(t("routine.home.empty"));
    expect(shown(page)).toEqual(everything);
    expect(page.text()).toContain(t("routine.home.repeatHint", { button: t("recurrence.button") }));
    expect(page.all("[data-routine-more]")).toHaveLength(0);
    await does(() => press(page.one("[data-routine-starter='rain']")));
    expect(open).toHaveBeenLastCalledWith("new", "rain");
    await does(() => press(page.one("[data-routine-scratch]")));
    expect(open).toHaveBeenLastCalledWith("new", undefined);
  });

  it("are four where neither AI nor the weather is allowed, with a line about the others", async () => {
    server.offers = { ai: false, web: false, weather: false };
    const page = await draw(list());
    expect(shown(page)).toEqual(["times", "remind", "added", "weekly"]);
    expect(page.one("[data-routine-more]").textContent).toBe("An administrator can allow more: AI and the weather.");
  });

  it.each([
    [{ ai: false, web: true, weather: true }, "An administrator can allow more: AI."],
    [{ ai: true, web: true, weather: false }, "An administrator can allow more: the weather."],
    [{ ai: true, web: false, weather: true }, "An administrator can allow more: the web."],
    [{ ai: true, web: false, weather: false }, "An administrator can allow more: the web and the weather."],
  ])("name only what is off (%o)", async (offers, line) => {
    server.offers = offers;
    const page = await draw(list());
    expect(page.one("[data-routine-more]").textContent).toBe(line);
  });

  it("have grey lines under them short enough for one line of the menu, in every language", () => {
    try {
      for (const language of ["en", "de", "fr", "es", "it"] as const) {
        setLocaleResolver(() => language);
        // The menu is 420 px wide: about 65 letters of their size.
        const lines = [t("routine.home.repeatHint", { button: t("recurrence.button") }), moreStarters(["ai", "weather"]), moreStarters(["web", "weather"])];
        for (const line of lines) expect(line.length, line).toBeLessThanOrEqual(60);
      }
    } finally {
      setLocaleResolver(() => "en");
    }
  });

  it("are a row a week and from scratch for a guest in a database's list", async () => {
    server.role = "guest";
    const page = await draw(list("db1"));
    expect(shown(page)).toEqual(["weekly"]);
    expect(page.all("[data-routine-scratch]")).toHaveLength(1);
    expect(page.all("[data-routine-more]")).toHaveLength(0);
    expect(server.asked.map((a) => a.path)).not.toContain("/ai/info");
  });

  it("come in a menu under the button, which a choice closes", async () => {
    const open = vi.fn();
    const page = await draw(<NewRoutineButton onOpen={open} />);
    await does(() => press(page.one("[data-routine-new]")));
    expect(page.all("[role='menu']")).toHaveLength(1);
    expect(page.all("[role='menuitem']")).toHaveLength(everything.length + 1);
    expect(doc.activeElement.getAttribute("data-routine-starter")).toBe("times");
    await does(() => press(page.one("[data-routine-starter='times']")));
    expect(open).toHaveBeenCalledWith("new", "times");
    expect(page.all("[role='menu']")).toHaveLength(0);
  });

  it("are not seen in that menu before it is known which there are, and no other comes once they are", async () => {
    let answer = () => {};
    server.held["/ai/info"] = new Promise<void>((resolve) => (answer = resolve));
    const page = await draw(<NewRoutineButton onOpen={() => {}} />);
    await does(() => press(page.one("[data-routine-new]")));
    const seen = () => !page.one("[data-routine-chooser]").getAttribute("class")?.includes("opacity-0");
    expect(seen()).toBe(false);
    await settled(MENU_WAIT_MS);
    expect([seen(), shown(page)]).toEqual([true, ["times", "remind", "added", "weekly"]]);
    await does(answer);
    expect(shown(page)).toHaveLength(4);
  });

  it("close at the browser's Back, which leaves the page where it is", async () => {
    history.entries = [
      { state: { idx: 0, key: "first" }, href: "http://app/reminders" },
      { state: { idx: 1, key: "second" }, href: "http://app/routines" },
    ];
    history.index = 1;
    const page = await draw(<NewRoutineButton onOpen={() => {}} />, "/routines", true);
    await does(() => press(page.one("[data-routine-new]")));
    await does(() => window.history.back());
    await settled();
    expect(page.all("[role='menu']")).toHaveLength(0);
    expect([address, history.index]).toEqual(["/routines", 1]);
    // The next one is the page's again.
    await does(() => window.history.back());
    expect(address).toBe("/reminders");
  });

  it("hold no link back", async () => {
    const page = await draw(<NewRoutineButton onOpen={() => {}} />, "/routines", true);
    await does(() => press(page.one("[data-routine-new]")));
    const go = vi.fn();
    leaveFor("/page/rules", go);
    expect(go).toHaveBeenCalledTimes(1);
  });
});

describe("the routines page", () => {
  const home = <RoutinesPage />;

  it("has its title, the button and the list, and no routine open", async () => {
    server.lists["/automations"] = listOf([routine("events")]);
    const page = await draw(home);
    expect(page.all("[data-routines-home]")).toHaveLength(1);
    expect(page.all("[data-routine-new]")).toHaveLength(1);
    expect(page.text()).toContain(t("routine.home.subtitle"));
    expect(page.all("[data-routine-editor]")).toHaveLength(0);
    expect(page.one("[data-routines-home]").getAttribute("class")).toContain("pb-24");
  });

  it("opens the routine its address names over the list, and closing goes to the list", async () => {
    server.lists["/automations"] = listOf([routine("events")]);
    const page = await draw(home, "/routines/abc");
    expect(page.one("[data-routine-editor]").getAttribute("data-routine-editor")).toBe("abc");
    expect(page.rows()).toEqual(["events"]);
    await does(() => press(page.one("[data-routine-cancel]")));
    expect(address).toBe("/routines");
    expect(page.all("[data-routine-editor]")).toHaveLength(0);
  });

  /** The list, reached from another page of the app: something lies behind it in the history. */
  async function cameFromElsewhere() {
    history.entries = [
      { state: { idx: 0, key: "first" }, href: "http://app/reminders" },
      { state: { idx: 1, key: "second" }, href: "http://app/routines" },
    ];
    history.index = 1;
    server.lists["/automations"] = listOf([routine("events")]);
    const page = await draw(home, "/routines", true);
    await does(() => press(page.one("[data-routine='events']").querySelectorAll("button")[0]));
    expect(address).toBe("/routines/events");
    // The router's entry for the routine, and on it the one the overlay adds for Back.
    expect(history.index).toBe(3);
    return page;
  }

  it.each([
    ["Cancel", (page: Awaited<ReturnType<typeof draw>>) => press(page.one("[data-routine-cancel]"))],
    ["the browser's Back", () => window.history.back()],
  ])("goes back to the list by %s: one step, and no entry added", async (_name, leave) => {
    const page = await cameFromElsewhere();
    await does(() => leave(page));
    await settled();
    expect(address).toBe("/routines");
    expect(page.all("[data-routine-editor]")).toHaveLength(0);
    // On the list's own entry: not replaced over the routine's (2), not one too far back (0).
    expect(history.index).toBe(1);
    await does(() => window.history.back());
    expect(address).toBe("/reminders");
  });

  it("hands the starter in the address to the editor", async () => {
    const page = await draw(home, "/routines/new?starter=rain");
    expect(page.one("[data-routine-editor]").getAttribute("data-routine-editor")).toBe("new");
    expect(seen.at(-1)).toMatchObject({ id: "new", starter: "rain" });
  });

  it("opens a row's routine at its address", async () => {
    server.lists["/automations"] = listOf([routine("events")]);
    const page = await draw(home);
    await does(() => press(page.one("[data-routine='events']").querySelectorAll("button")[0]));
    expect(address).toBe("/routines/events");
    expect(page.one("[data-routine-editor]").getAttribute("data-routine-editor")).toBe("events");
  });

  it("closes the sheet of a phone before it opens what was chosen", async () => {
    phone = true;
    server.lists["/automations"] = listOf([routine("events")]);
    const page = await draw(home);
    await does(() => press(page.one("[data-routine-new]")));
    expect(page.all("[role='dialog']")).toHaveLength(1);
    expect(history.index).toBe(1);
    await does(() => press(page.one("[data-routine-starter='times']")));
    expect(address).toBe("/routines/new?starter=times");
    expect(seen.at(-1)).toMatchObject({ id: "new", starter: "times" });
    expect(page.all("[data-routine-chooser]")).toHaveLength(0);
    // One entry, the editor's: the sheet's is gone.
    expect(history.index).toBe(1);
  });
});

/** A routine as its own route gives it, run only by hand. */
const stored = (id: string) => ({
  automation: {
    id,
    databaseId: null,
    name: id,
    enabled: false,
    pausedReason: null,
    trigger: { type: "manual" },
    conditions: [],
    timeZone: "UTC",
    steps: [{ type: "webhook", url: "https://example.org/hook" }],
    access: { edit: "owner", ask: false },
    createdBy: "u1",
    createdByName: "Alex",
    runs: [],
  },
  can,
  reduced: false,
  nextRunAt: null,
  refs,
});

describe("a Run now of the list that is answered late", () => {
  /** The home page with two routines run by hand, "Run now" of the first pressed and not yet answered. */
  async function pressed() {
    server.lists["/automations"] = listOf(["a", "b"].map((id) => routine(id, { trigger: { type: "manual" } })));
    server.lists["/automations/a?runs=20"] = stored("a");
    server.lists["/automations/b?runs=20"] = stored("b");
    server.lists["/automations/a/run"] = { run: { id: "run1" } };
    let release = () => {};
    server.held["/automations/a/run"] = new Promise<void>((done) => (release = done));
    const page = await draw(<RoutinesPage />, "/routines", true);
    await does(() => press(page.one("[data-routine='a']").querySelectorAll("[data-routine-run-now]")[0]));
    const answer = async () => {
      await does(release);
      await settled();
    };
    const open = async (id: string) => {
      await does(() => press(page.one(`[data-routine='${id}']`).querySelectorAll("button")[0]));
      await settled();
    };
    return { page, answer, open };
  }

  it("leaves another routine that was opened meanwhile, with what was typed, and Cancel closes it in one step", async () => {
    const { page, answer, open } = await pressed();
    await open("b");
    const name = () => page.one("[data-routine-name]");
    expect(propsOf(name()).value).toBe("b");
    await does(() => void propsOf(name()).onChange({ target: { value: "Water the plants" } }));
    // Two entries: the address of the routine, and the one the overlay adds for Back.
    expect(history.index).toBe(2);
    await answer();
    expect(address).toBe("/routines/b");
    expect(page.one("[data-routine-editor]").getAttribute("data-routine-editor")).toBe("b");
    expect(propsOf(name()).value).toBe("Water the plants");
    expect(history.index).toBe(2);
    await does(() => press(page.one("[data-routine-cancel]")));
    await settled();
    expect(server.questions).toEqual([t("common.discardChanges")]);
    expect(page.all("[data-routine-editor]")).toHaveLength(0);
    expect(address).toBe("/routines");
    expect(history.index).toBe(0);
  });

  it("adds no entry to the history when the routine that ran is the one opened", async () => {
    const { page, answer, open } = await pressed();
    await open("a");
    await answer();
    expect(address).toBe("/routines/a");
    expect(history.index).toBe(2);
    await does(() => press(page.one("[data-routine-cancel]")));
    await settled();
    expect(page.all("[data-routine-editor]")).toHaveLength(0);
    expect(history.index).toBe(0);
  });

  it.each([
    ["the menu", false],
    ["the sheet of a phone", true],
  ])("leaves %s of New routine where it is", async (_name, small) => {
    phone = small;
    const { page, answer } = await pressed();
    await does(() => press(page.one("[data-routine-new]")));
    const entries = history.index;
    await answer();
    expect(address).toBe("/routines");
    expect(page.all("[data-routine-chooser]")).toHaveLength(1);
    expect(page.all("[data-routine-editor]")).toHaveLength(0);
    expect(history.index).toBe(entries);
  });

  it("still shows the run when nothing was opened, also after something was closed again", async () => {
    const { page, answer, open } = await pressed();
    await open("b");
    await does(() => press(page.one("[data-routine-cancel]")));
    await settled();
    await answer();
    expect(address).toBe("/routines/a?tab=history&run=run1");
    expect(page.one("[data-routine-editor]").getAttribute("data-routine-editor")).toBe("a");
  });
});

describe("going from one routine to another while one is open", () => {
  /** The list with two routines, the first of them open, and what is on screen. */
  async function opened() {
    server.lists["/automations"] = listOf([routine("a"), routine("b")]);
    const page = await draw(<RoutinesPage />, "/routines", true);
    await does(() => press(page.one("[data-routine='a']").querySelectorAll("button")[0]));
    const shown = () => page.all("[data-routine-editor]").map((d) => [d.getAttribute("data-routine-editor"), d.parentNode!.hasAttribute("data-closing") ? "closing" : "open"]);
    const cancel = async () => {
      await does(() => press(page.one("[data-routine-cancel]")));
      await settled();
    };
    const steps = async (delta: number) => {
      await does(() => history.go(delta));
      await settled();
    };
    expect(shown()).toEqual([["a", "open"]]);
    return { page, shown, cancel, steps };
  }

  it("by a link: the other one opens, and closing it leads back to the first, which can be closed too", async () => {
    const { page, shown, cancel } = await opened();
    await does(() => void follow("/routines/b"));
    expect(shown()).toEqual([["b", "open"]]);
    await cancel();
    expect(address).toBe("/routines/a");
    expect(shown()).toEqual([["a", "open"]]);
    await cancel();
    expect(address).toBe("/routines");
    expect(page.all("[data-routine-editor]")).toHaveLength(0);
    expect(history.index).toBe(0);
  });

  it("by the browser's back and forward", async () => {
    const { shown, cancel, steps } = await opened();
    await does(() => void follow("/routines/b"));
    await steps(-1);
    expect(address).toBe("/routines/a");
    expect(shown()).toEqual([["a", "open"]]);
    await steps(1);
    expect(address).toBe("/routines/b");
    expect(shown()).toEqual([["b", "open"]]);
    await cancel();
    expect(shown()).toEqual([["a", "open"]]);
    await cancel();
    expect(address).toBe("/routines");
  });

  it("while the first one is closing: the other one stays", async () => {
    const { page, shown, cancel } = await opened();
    await does(() => {
      press(page.one("[data-routine-cancel]"));
      void follow("/routines/b");
    });
    await settled();
    expect(address).toBe("/routines/b");
    expect(shown()).toEqual([["b", "open"]]);
    await cancel();
    expect(shown()).toEqual([["a", "open"]]);
  });
});

describe("leaving a routine with something unsaved", () => {
  /** The home page with the routine "a" open, reached from the start page, and its name changed. */
  async function changed({ untouched = false } = {}) {
    history.entries = [
      { state: { idx: 0, key: "first" }, href: "http://app/" },
      { state: { idx: 1, key: "second" }, href: "http://app/routines" },
    ];
    history.index = 1;
    server.lists["/automations"] = listOf(["a", "b"].map((id) => routine(id, { trigger: { type: "manual" } })));
    for (const id of ["a", "b"]) server.lists[`/automations/${id}?runs=20`] = stored(id);
    const page = await draw(
      <Routes>
        <Route path="/routines/:routineId?" element={<RoutinesPage />} />
        <Route path="*" element={<p data-elsewhere />} />
      </Routes>,
      "/routines",
      true,
    );
    await does(() => press(page.one("[data-routine='a']").querySelectorAll("button")[0]));
    await settled();
    const name = () => page.one("[data-routine-name]");
    if (!untouched) await does(() => void propsOf(name()).onChange({ target: { value: "Water the plants" } }));
    const go = async (way: () => void) => {
      await does(way);
      await settled();
    };
    const kept = () => {
      expect(address).toBe("/routines/a");
      expect(history.href).toBe("http://app/routines/a");
      expect(propsOf(name()).value).toBe("Water the plants");
    };
    return { page, go, kept, name };
  }

  const ways: [string, () => void, string][] = [
    ["a link in a run", () => goToPage("/page/rules"), "/page/rules"],
    ["the search of the app", () => void follow("/page/rules"), "/page/rules"],
    ["a way to another routine", () => void follow("/routines/b"), "/routines/b"],
    ["a way that replaces the address", () => void follow("/account", { replace: true }), "/account"],
    ["the browser's Back", () => history.back(), "/routines"],
    ["a longer way back", () => history.go(-3), "/"],
  ];

  it.each(ways)("asks first on %s, and stays or goes as answered", async (_way, leave, to) => {
    const { page, go, kept } = await changed();
    server.answers.push(false);
    await go(leave);
    expect(server.questions).toEqual([t("common.discardChanges")]);
    kept();
    // Asked again, and in no other place than before.
    if (to === "/") return;
    await go(leave);
    expect(server.questions).toHaveLength(2);
    expect(address).toBe(to);
    expect(history.href).toBe(`http://app${to}`);
    expect(page.all("[data-routine-editor]").map((e) => e.getAttribute("data-routine-editor"))).toEqual(to === "/routines/b" ? ["b"] : []);
  });

  it("goes a longer way back once that is agreed to", async () => {
    const { page, go } = await changed();
    await go(() => history.go(-3));
    expect(server.questions).toHaveLength(1);
    expect(address).toBe("/");
    expect(page.all("[data-elsewhere]")).toHaveLength(1);
  });

  it("can still be closed in one step after staying on a longer way back", async () => {
    const { page, go } = await changed();
    server.answers.push(false);
    await go(() => history.go(-3));
    await go(() => press(page.one("[data-routine-cancel]")));
    expect(page.all("[data-routine-editor]")).toHaveLength(0);
    expect(address).toBe("/");
  });

  it("keeps it while Back is pressed again under the question", async () => {
    const { go, kept } = await changed();
    let answer: (yes: boolean) => void = () => {};
    server.answers.push(new Promise((done) => (answer = done)));
    await go(() => history.back());
    await go(() => history.back());
    expect(address).toBe("/routines/a");
    expect(server.questions).toHaveLength(1);
    await go(() => answer(false));
    kept();
  });

  it("leads back to the routine from the page a link opened", async () => {
    const { page, go } = await changed();
    await go(() => goToPage("/page/rules"));
    await go(() => history.back());
    expect(address).toBe("/routines/a");
    expect(page.one("[data-routine-editor]").getAttribute("data-routine-editor")).toBe("a");
  });

  it.each(ways)("asks nothing on %s when nothing was changed", async (_way, leave, to) => {
    const { go } = await changed({ untouched: true });
    await go(leave);
    expect(server.questions).toEqual([]);
    expect(address).toBe(to);
  });

  it("asks nothing for another tab of the same routine", async () => {
    const { go, name } = await changed();
    await go(() => void follow("/routines/a?tab=history"));
    expect(server.questions).toEqual([]);
    expect(propsOf(name()).value).toBe("Water the plants");
  });

  it("has the browser ask before the page is loaded anew, only while there is something to lose", async () => {
    const unload = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const { go, name } = await changed();
    expect(unload()).toBe(true);
    await go(() => propsOf(name()).onChange({ target: { value: "a" } }));
    expect(unload()).toBe(false);
  });
});

describe("the routes of routines", () => {
  const open = async (at: string) => {
    const page = await draw(<App />, at);
    // The page is loaded when it is first asked for.
    await settled();
    await settled();
    return page;
  };

  it("draw the list, with a routine over it at /routines/:id", async () => {
    server.lists["/automations"] = listOf([routine("events")]);
    const page = await open("/routines/abc");
    expect(page.all("[data-routines-home]")).toHaveLength(1);
    expect(page.one("[data-routine-editor]").getAttribute("data-routine-editor")).toBe("abc");
  });

  it("do not exist for a guest", async () => {
    server.role = "guest";
    const page = await open("/routines/abc");
    expect(address).toBe("/");
    expect(page.all("[data-routines-home]")).toHaveLength(0);
  });
});

describe("the start of the app", () => {
  it("watches the browser's history before the router does, which would take a page with unsaved changes away", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const main = readFileSync(join(__dirname, "../src/main.tsx"), "utf8");
    expect(main.indexOf("\nwatchHistory();")).toBeGreaterThan(0);
    expect(main.indexOf("\nwatchHistory();")).toBeLessThan(main.indexOf("createRoot("));
  });
});

describe("the code of routines", () => {
  it("is not part of the first load: the app loads the page lazily, the doors to it import nothing of it", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const read = (file: string) => readFileSync(join(__dirname, "../src", file), "utf8");
    for (const file of ["components/SidebarShortcuts.tsx", "components/appActions.tsx", "components/TabBar.tsx", "pages/RemindersPage.tsx"])
      expect([file, /"(\.\.?\/)+routines\//.test(read(file))]).toEqual([file, false]);
    const app = read("App.tsx");
    expect(app.match(/"\.\/routines\/[^"]*"/g)).toEqual(['"./routines/RoutinesPage"']);
    expect(app).toContain('lazy(() => import("./routines/RoutinesPage")');
  });
});
