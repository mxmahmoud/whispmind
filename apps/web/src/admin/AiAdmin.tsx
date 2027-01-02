/**
 * "Administration › AI": what the assistant may do beyond answering (change things in the chat, use the web, work for
 * routines in steps on the server: AI runs), for whom and how much, and everyone's runs without their text. The chat
 * goes by the same switches as routines do. Which service answers, with which model, key, effort, search service and
 * daily request limits, is set on the AI assistant plugin's own settings.
 */
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import {
  AI_RUN_LIMITS,
  instanceSettingsInput,
  isOpenAiRun,
  t,
  type AiAdminRun,
  type InstanceSettings,
  type MessageKey,
} from "@whispmind/shared";
import { api, ApiError } from "../lib/api";
import { askConfirm } from "../lib/confirm";
import { FOCUS_RING } from "../lib/nextFocus";
import { websitesFromText } from "../buttons/aiStepForm";
import { CheckSetting, MoreSettings, NamedField, WithHelp } from "../components/HelpSign";
import { Button, ErrorText } from "../components/ui";
import { adminPath } from "./sections";
import { canStopRun, entryOf, originText, runDate, runProblemText, runStatusText } from "../ai/AiActivity";
import { isRunsOff } from "../ai/api";
import { AI_INFO_KEY } from "../ai/hooks";
import { formatElapsed } from "../ai/runState";
import { AiUsage } from "./AiUsage";

const settingsKey = ["admin", "settings"];
/** What the assistant plugin says of itself. It changes with the plugin, so a change of plugins reads it again. */
export const AI_SERVICE_KEY = ["admin", "ai", "service"] as const;
const runsKey = ["admin", "ai", "runs"];

/** How often the list of runs is read while one is under way, and otherwise (only their owners get live events). */
const RUNS_BUSY_MS = 5_000;
const RUNS_IDLE_MS = 30_000;
export const AI_ADMIN_RUNS = 50;

/** A setting: its name, the line under it where the name doesn't say it all, and what waits behind the help sign. */
interface Explained {
  key: keyof InstanceSettings;
  label: MessageKey;
  line?: MessageKey;
  more?: MessageKey;
  /** Folded under "More". */
  rare?: true;
}
const lineOf = (setting: Explained) => setting.line && t(setting.line);

export const AI_SWITCHES = [
  { key: "aiRuns", label: "ai.admin.enable", line: "ai.admin.enableLine", more: "ai.admin.enableHelp" },
  { key: "aiAutomations", label: "ai.admin.automations", line: "ai.admin.automationsLine", more: "ai.admin.automationsHelp" },
  { key: "aiRunGuests", label: "ai.admin.guests", more: "ai.admin.guestsHelp" },
  { key: "aiWeb", label: "ai.admin.web", line: "ai.admin.webLine", more: "ai.admin.webHelp" },
] as const satisfies readonly Explained[];

export const AI_WEB_LISTS = [
  { key: "aiWebAllow", label: "ai.admin.allow", line: "ai.admin.allowLine", more: "ai.admin.allowHelp" },
  { key: "aiWebDeny", label: "ai.admin.deny", line: "ai.admin.denyLine", more: "ai.admin.denyHelp" },
] as const satisfies readonly Explained[];

export const AI_LIMIT_FIELDS = [
  { key: "aiRunsPerDay", label: "ai.admin.runsPerDay", more: "ai.admin.runsPerDayHelp" },
  { key: "aiAutomationsPerDay", label: "ai.admin.automationsPerDay", more: "ai.admin.automationsPerDayHelp" },
  { key: "aiRunKeepDays", label: "ai.admin.keepDays", line: "ai.admin.keepDaysLine", more: "ai.admin.keepDaysHelp" },
  { key: "aiRunCalls", label: "ai.admin.calls", line: "ai.admin.callsLine", more: "ai.admin.callsHelp", rare: true },
  { key: "aiRunMinutes", label: "ai.admin.minutes", more: "ai.admin.minutesHelp", rare: true },
  { key: "aiRunsParallel", label: "ai.admin.parallel", more: "ai.admin.parallelHelp", rare: true },
  { key: "aiCallsParallel", label: "ai.admin.callsParallel", line: "ai.admin.callsParallelHelp", rare: true },
] as const satisfies readonly Explained[];

type LimitKey = (typeof AI_LIMIT_FIELDS)[number]["key"];
type ListKey = (typeof AI_WEB_LISTS)[number]["key"];
/** What is typed and not saved yet. */
export type LimitDraft = Partial<Record<LimitKey, string>>;
export type ListDraft = Partial<Record<ListKey, string>>;

/** The bounds the server holds a limit to, from the settings' own schema. */
export function limitBounds(key: LimitKey): { min: number; max: number } {
  const schema = instanceSettingsInput.shape[key].unwrap();
  return { min: schema.minValue!, max: schema.maxValue! };
}

/** What saving the limits sends: the typed ones only. An emptied field keeps its value. */
export function limitPatch(draft: LimitDraft): Partial<InstanceSettings> {
  const patch: Partial<Record<LimitKey, number>> = {};
  for (const { key } of AI_LIMIT_FIELDS) {
    const typed = draft[key]?.trim();
    if (typed) patch[key] = Number(typed);
  }
  return patch;
}

/** What saving the domain lists sends: one entry per line, the typed lists only. */
export function listPatch(draft: ListDraft): Partial<InstanceSettings> {
  const patch: Partial<Record<ListKey, string[]>> = {};
  for (const { key } of AI_WEB_LISTS) {
    const typed = draft[key];
    if (typed !== undefined) patch[key] = websitesFromText(typed.toLowerCase());
  }
  return patch;
}

/**
 * Why the search service can't be used, or didn't answer the last search, as the plugin names it (`reason.code`,
 * plugins/assistant/web.js). `{detail}` is a status, or words of the service or of the system.
 */
const SEARCH_ERRORS = [
  "no_address",
  "bad_address",
  "password_address",
  "private_address",
  "no_key",
  "key",
  "plan",
  "quota",
  "json_off",
  "refused",
  "redirected",
  "rate_limited",
  "limiter",
  "unreachable",
  "unavailable",
  "timeout",
  "bad_answer",
  "engines",
] as const;

/** What the assistant plugin says of itself to administrators (GET /api/plugins/assistant/info). */
export interface AssistantService {
  available?: boolean;
  configured?: boolean;
  /** `error` is technical and in English; `reason` is the same as a code to translate, when it has one. */
  web?: { service: string; host: string | null; ready: boolean; error: string | null; reason?: { code: string; detail?: string } | null } | null;
}

/** What is wrong with the search service, in the reader's language; the plugin's own words for what has no text here. */
export function searchErrorText(web: Pick<NonNullable<AssistantService["web"]>, "error" | "reason">): string {
  const code = SEARCH_ERRORS.find((known) => known === web.reason?.code);
  return code ? t(`ai.admin.searchError.${code}`, { detail: web.reason?.detail ?? "" }) : (web.error ?? "");
}

/** To the AI assistant's row of the plugins, opened: what comes after # names it. */
function AssistantLink() {
  return (
    <Link
      to={`${adminPath("plugins")}#assistant`}
      className="text-blue-600 hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center dark:text-blue-400"
      data-ai-plugin-link
    >
      {t("ai.admin.pluginLink")}
    </Link>
  );
}

/** What is saved on its own: each switch, the domain lists and the limits. */
export type SavePart = (typeof AI_SWITCHES)[number]["key"] | "lists" | "limits";
/** How the last save went: `error` is null when it was saved. */
export type SaveOutcome = { part: SavePart; error: unknown } | null;

/** The outcome of a save, beside what was saved: the section is too long to tell it in one place. */
export function SaveResult({ outcome, part }: { outcome: SaveOutcome; part: SavePart }) {
  if (outcome?.part !== part) return null;
  return (
    <div className="mt-1" data-ai-save={part}>
      {outcome.error ? (
        <div role="alert">
          <ErrorText error={outcome.error} />
        </div>
      ) : (
        <p className="flex items-center gap-1 text-sm text-green-600" role="status">
          <Check size={14} /> {t("common.saved")}
        </p>
      )}
    </div>
  );
}

/** The search service beside the web switch: chosen in the plugin, shown here with what is wrong with it. */
function SearchStatus({ web }: { web: AssistantService["web"] }) {
  if (web === undefined) return null;
  const problem = !!web && (!!web.error || !web.ready);
  // A service of one's own without an address has no host yet.
  const host = web ? web.host || (web.service === "searx" ? "SearXNG" : web.service) : "";
  return (
    <p className={`mt-1 ms-6 ${problem || !web ? "text-amber-700 dark:text-amber-400" : "text-neutral-500 dark:text-neutral-400"}`} data-ai-search>
      {!web
        ? t("ai.admin.searchNone")
        : web.error
          ? t("ai.admin.searchProblem", { host, error: searchErrorText(web) })
          : t(web.ready ? "ai.admin.searchHost" : "ai.admin.searchNotReady", { host })}
    </p>
  );
}

export function AiAdmin() {
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: settingsKey, queryFn: async () => (await api<{ settings: InstanceSettings }>("/admin/settings")).settings });
  // null: the plugin is off (its routes answer 404).
  const service = useQuery({
    queryKey: AI_SERVICE_KEY,
    queryFn: () =>
      api<AssistantService>("/plugins/assistant/info").catch((e) => {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }),
    refetchOnMount: "always",
  });
  const [outcome, setOutcome] = useState<SaveOutcome>(null);
  const [limits, setLimits] = useState<LimitDraft>({});
  const [lists, setLists] = useState<ListDraft>({});
  const s = settings.data;
  if (!s) return null;

  /** Saves a change; false when the server refused it (the error is shown). Settings left out keep their value. */
  async function save(part: SavePart, patch: Partial<InstanceSettings>): Promise<boolean> {
    setOutcome(null);
    try {
      const res = await api<{ settings: InstanceSettings }>("/admin/settings", { method: "PUT", body: patch });
      qc.setQueryData(settingsKey, res.settings);
      // With runs off their list isn't read again (the route answers 404): it leaves the page with these settings.
      await Promise.all([qc.invalidateQueries({ queryKey: AI_INFO_KEY }), res.settings.aiRuns && qc.invalidateQueries({ queryKey: runsKey })]);
      setOutcome({ part, error: null });
      return true;
    } catch (error) {
      setOutcome({ part, error });
      return false;
    }
  }

  /** Something typed since: "Saved" no longer holds. An error stays until the next save. */
  const unmarkSaved = () => setOutcome((o) => (o?.error ? o : null));

  const toggle = (key: (typeof AI_SWITCHES)[number]["key"], on: boolean) => {
    // The web turned on takes the domains typed and not saved yet along, so that they hold from the first moment.
    const typed = key === "aiWeb" && on ? listPatch(lists) : {};
    void save(key, { ...typed, [key]: on }).then((ok) => ok && key === "aiWeb" && on && setLists({}));
  };

  const saveLists = (e: FormEvent) => {
    e.preventDefault();
    void save("lists", listPatch(lists)).then((ok) => ok && setLists({}));
  };

  const saveLimits = (e: FormEvent) => {
    e.preventDefault();
    const patch = limitPatch(limits);
    if (!Object.keys(patch).length) return setLimits({});
    void save("limits", patch).then((ok) => ok && setLimits({}));
  };

  const missing = service.data === null || service.data?.configured === false;
  const help: Partial<Record<LimitKey, Record<string, number>>> = {
    aiRunsPerDay: { perHour: AI_RUN_LIMITS.perHour, open: AI_RUN_LIMITS.openPerUser },
    aiAutomationsPerDay: { max: AI_RUN_LIMITS.perAutomationDay },
    aiRunMinutes: { max: AI_RUN_LIMITS.maxMinutes },
  };

  const rare = AI_LIMIT_FIELDS.filter((field) => "rare" in field);
  const limit = (field: (typeof AI_LIMIT_FIELDS)[number]) => {
    const { min, max } = limitBounds(field.key);
    return (
      <NamedField key={field.key} label={t(field.label)} line={lineOf(field)} more={"more" in field && t(field.more, help[field.key])}>
        <input
          type="number"
          className="w-28 rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-neutral-500 dark:border-neutral-700 dark:bg-neutral-800"
          min={min}
          max={max}
          step={1}
          required
          value={limits[field.key] ?? String(s[field.key])}
          onChange={(e) => {
            unmarkSaved();
            setLimits((x) => ({ ...x, [field.key]: e.target.value }));
          }}
          data-ai-setting={field.key}
        />
      </NamedField>
    );
  };

  return (
    <section data-ai-admin>
      <WithHelp about={t("ai.admin.title")} more={t("ai.admin.intro")} className="mb-1">
        <h2 className="text-lg font-semibold">{t("ai.admin.title")}</h2>
      </WithHelp>
      <p className="mb-4 text-sm">
        <AssistantLink />
      </p>
      <ErrorText error={service.error} />
      {missing && (
        <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200" data-ai-no-service>
          {t("ai.admin.pluginOff")}
        </p>
      )}

      <div className="space-y-4 text-sm">
        {AI_SWITCHES.map((setting) => {
          const { key, label } = setting;
          const dimmed = key !== "aiRuns" && !s.aiRuns;
          return (
            <div key={key}>
              <CheckSetting
                className={dimmed ? "opacity-60" : ""}
                label={t(label)}
                help={lineOf(setting)}
                more={t(setting.more)}
                checked={s[key]}
                disabled={dimmed}
                onChange={(e) => toggle(key, e.target.checked)}
                data-ai-setting={key}
              />
              {key === "aiWeb" && <SearchStatus web={service.data?.web} />}
              <div className="ms-6">
                <SaveResult outcome={outcome} part={key} />
              </div>
            </div>
          );
        })}
      </div>

      {/* Editable while the web is off too, so that the domains can be listed before it is turned on. */}
      <MoreSettings count={AI_WEB_LISTS.length} set={AI_WEB_LISTS.filter(({ key }) => s[key].length).length} className="mt-1 ms-6">
        <form onSubmit={saveLists}>
          <div className="grid gap-3 sm:grid-cols-2">
            {AI_WEB_LISTS.map(({ key, label, line, more }) => (
              <NamedField key={key} label={t(label)} line={t(line)} more={t(more)}>
                <textarea
                  className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 font-mono text-sm outline-none focus:border-neutral-500 dark:border-neutral-700 dark:bg-neutral-800"
                  rows={4}
                  spellCheck={false}
                  placeholder="example.org"
                  value={lists[key] ?? s[key].join("\n")}
                  onChange={(e) => {
                    unmarkSaved();
                    setLists((x) => ({ ...x, [key]: e.target.value }));
                  }}
                  data-ai-setting={key}
                />
              </NamedField>
            ))}
          </div>
          <Button type="submit" className="mt-1" disabled={!Object.keys(lists).length}>
            {t("common.save")}
          </Button>
          <SaveResult outcome={outcome} part="lists" />
        </form>
      </MoreSettings>

      <form className="mt-6 text-sm" onSubmit={saveLimits}>
        <h3 className="mb-2 font-medium">{t("ai.admin.limits")}</h3>
        <div className="grid gap-4 sm:grid-cols-2">{AI_LIMIT_FIELDS.filter((field) => !("rare" in field)).map(limit)}</div>
        <MoreSettings count={rare.length} className="mt-3">
          <div className="grid gap-4 sm:grid-cols-2">{rare.map(limit)}</div>
        </MoreSettings>
        <Button type="submit" className="mt-3" disabled={!Object.keys(limits).length}>
          {t("common.save")}
        </Button>
        <SaveResult outcome={outcome} part="limits" />
      </form>

      {/* Also with runs off: the questions of the chat take tokens too. */}
      <AiUsage />

      {/* With runs off the routes of runs answer 404. */}
      {s.aiRuns && <AiAdminRuns />}
    </section>
  );
}

/** Everyone's runs: whose, where from and how they go, never what was asked or answered. */
export function AiAdminRuns() {
  const qc = useQueryClient();
  const runs = useQuery({
    queryKey: runsKey,
    queryFn: async () => {
      try {
        return (await api<{ runs: AiAdminRun[] }>(`/admin/ai/runs?limit=${AI_ADMIN_RUNS}`)).runs;
      } catch (e) {
        // Turned off elsewhere meanwhile: the settings are read again, which takes the list off the page.
        if (isRunsOff(e)) void qc.invalidateQueries({ queryKey: settingsKey });
        throw e;
      }
    },
    refetchOnMount: "always",
    refetchInterval: (query) => (query.state.data?.some((r) => isOpenAiRun(r.status)) ? RUNS_BUSY_MS : RUNS_IDLE_MS),
  });
  const stop = useMutation({
    mutationFn: (id: string) => api(`/admin/ai/runs/${encodeURIComponent(id)}/cancel`, { method: "POST" }),
    onSettled: () => qc.invalidateQueries({ queryKey: runsKey }),
  });

  return (
    <div className="mt-6 border-t border-neutral-200 pt-6 text-sm dark:border-neutral-800">
      <WithHelp about={t("ai.admin.runs")} more={t("ai.admin.runsHelp", { count: AI_ADMIN_RUNS })} className="mb-1">
        <h3 className="font-medium">{t("ai.admin.runs")}</h3>
      </WithHelp>
      <p className="mb-2 text-neutral-500 dark:text-neutral-400">{t("ai.admin.runsLine")}</p>
      {runs.data && !runs.data.length && <p className="text-neutral-500 dark:text-neutral-400">{t("ai.admin.runsNone")}</p>}
      <ul className="max-h-96 divide-y divide-neutral-200 overflow-y-auto dark:divide-neutral-800" data-ai-admin-runs>
        {runs.data?.map((run) => {
          const problem = runProblemText(run);
          const name = run.person.name || run.person.email;
          return (
            <li
              key={run.id}
              tabIndex={-1}
              className={`flex flex-wrap items-center gap-x-3 gap-y-1 py-2 focus-visible:ring-inset ${FOCUS_RING}`}
              data-ai-admin-run={run.status}
            >
              <div className="min-w-0 flex-1 basis-60">
                <p className="break-words">
                  <span className="font-medium">{name}</span>
                  {run.person.name && <span className="text-neutral-500 dark:text-neutral-400"> {run.person.email}</span>}
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {originText(run.origin)} · {runStatusText(run)} · {runDate(run.createdAt)} · {t("ai.activity.calls", { calls: run.calls, max: run.maxCalls })} ·{" "}
                  {t("ai.admin.worked", { time: formatElapsed(run.durationMs) })}
                  {run.tokensIn !== null && run.tokensOut !== null && ` · ${t("ai.admin.usageRun", { in: run.tokensIn, out: run.tokensOut })}`}
                </p>
                {problem && <p className="text-xs break-words text-neutral-500 dark:text-neutral-400">{problem}</p>}
              </div>
              {canStopRun(run) && (
                <Button
                  variant="danger"
                  disabled={stop.isPending}
                  aria-label={t("ai.admin.stopRun", { name })}
                  onClick={async (e) => {
                    const entry = entryOf(e.currentTarget);
                    if (!(await askConfirm(t("ai.admin.stopConfirm", { name }), { danger: true, confirmLabel: t("ai.card.stop") }))) return;
                    // The button goes away with the run's work.
                    entry?.focus();
                    stop.mutate(run.id);
                  }}
                  data-ai-admin-stop
                >
                  {t("ai.card.stop")}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <ErrorText error={runs.error ?? stop.error} />
    </div>
  );
}
