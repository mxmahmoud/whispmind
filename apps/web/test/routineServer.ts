import { usesAi, type AutomationHold, type DatabaseRow, type RoutineSummary } from "@whispmind/shared";
import { FakeNode } from "./fakeDom";
import { DATABASE, standIn } from "./routineStandIn";

// What the stand-in of the overlay lacks for the history, trials and the database's dialog: the list of a database, the
// rows a trial can take, the results that wait, and a run that shows up in the history.

const base = standIn.api;

// The fake page looks for attributes and tags; a dialog that opens also looks for menus by their class.
const matches = FakeNode.prototype.matches;
FakeNode.prototype.matches = function (this: FakeNode, selector: string) {
  return selector
    .split(/,\s*/)
    .some((one) => (one.startsWith(".") ? (this.getAttribute("class") ?? "").split(" ").includes(one.slice(1)) : matches.call(this, one)));
};

export const more = {
  holds: [] as AutomationHold[],
  rows: [] as DatabaseRow[],
  /** While set, "Run now" is answered only once it is resolved: the request is on its way. */
  run: null as Promise<void> | null,
  /** The same for "Apply" and "Dismiss". */
  decide: null as Promise<void> | null,
};

const summaryOf = (a: ReturnType<typeof standIn.routines.get> & object): RoutineSummary => ({
  id: a.id,
  name: a.name,
  databaseId: a.databaseId,
  enabled: a.enabled,
  pausedReason: a.pausedReason,
  mine: a.createdBy === standIn.user.id,
  ownerName: a.createdByName,
  trigger: a.trigger,
  nextRunAt: null,
  lastRun: null,
  holds: 0,
  can: { edit: true, pause: true, turnOn: true, run: true, delete: true },
  reduced: false,
  usesAi: usesAi(a.steps),
  usesWeather: a.conditions.some((c) => c.type === "weather"),
});

/** Takes the requests named here; everything else goes to the stand-in of the overlay. */
export function serve() {
  more.holds = [];
  more.rows = [];
  more.run = null;
  more.decide = null;
  standIn.api = async (path: string, init: { method?: string; body?: any } = {}) => {
    const method = init.method ?? "GET";
    const [route, query] = path.split("?") as [string, string?];
    const note = () => standIn.calls.push({ method, path, body: init.body });
    const refused = () => {
      const refusal = standIn.refusal;
      standIn.refusal = null;
      if (refusal) throw refusal;
    };
    if (method === "GET" && route === "/automations") {
      note();
      const database = new URLSearchParams(query).get("database");
      const routines = [...standIn.routines.values()].filter((a) => !database || a.databaseId === database).map(summaryOf);
      return { routines, refs: { pages: {}, views: {}, people: {} }, nextCursor: null };
    }
    if (method === "GET" && route === `/databases/${DATABASE.id}`) {
      note();
      return { database: { ...DATABASE, rows: more.rows } };
    }
    if (method === "GET" && /^\/automations\/[^/]+\/holds$/.test(route)) {
      note();
      return { holds: more.holds };
    }
    const decided = /^\/automations\/[^/]+\/runs\/([^/]+)\/(apply|dismiss)$/.exec(route);
    if (decided) {
      note();
      refused();
      await more.decide;
      more.holds = more.holds.filter((h) => h.runId !== decided[1]);
      return decided[2] === "apply" ? { run: {} } : { ok: true };
    }
    const run = /^\/automations\/([^/]+)\/run$/.exec(route);
    if (run) {
      note();
      refused();
      await more.run;
      const stored = standIn.routines.get(run[1]!)!;
      const line = {
        id: "run1",
        aiRunId: null,
        at: new Date().toISOString(),
        rowId: null,
        rowTitle: "",
        error: null,
        note: null,
        status: "queued" as const,
        reason: null,
        durationMs: null,
        outcome: init.body?.trial ? { trial: true as const } : null,
      };
      standIn.routines.set(stored.id, { ...stored, runs: [line, ...stored.runs] });
      return { automation: stored, run: { id: "run1" } };
    }
    return base(path, init);
  };
}

export function restore() {
  standIn.api = base;
}
