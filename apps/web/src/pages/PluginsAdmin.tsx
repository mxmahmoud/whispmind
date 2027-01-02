import { Fragment, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "react-router-dom";
import { ChevronRight, CircleAlert, CircleCheck, PackagePlus, RefreshCw, Search, Trash2, X } from "lucide-react";
import { changedTies, foldText, t, type AdminPluginInfo, type PluginSetting } from "@whispmind/shared";
import { api } from "../lib/api";
import { pickFiles } from "../editor/upload";
import { CheckSetting, HelpSign, LineWithHelp, MoreSettings, WithHelp } from "../components/HelpSign";
import { Button, ErrorText, Rich } from "../components/ui";
import { askConfirm } from "../lib/confirm";
import { forInputMethod } from "../lib/focus";
import { AI_SERVICE_KEY } from "../admin/AiAdmin";
import { adminPath } from "../admin/sections";
import { AI_INFO_KEY } from "../ai/hooks";
import { VoiceExtras } from "../ai/voice/VoiceExtras";
import { VoiceStatus } from "../ai/voice/VoiceStatus";
import { wasPutBack } from "../lib/scrollMemory";
import { dirFor } from "../lib/direction";
import { linked, sectionsOf, splitHelp } from "../lib/helpText";

interface AdminPluginList {
  plugins: AdminPluginInfo[];
  broken: { dir: string; error: string }[];
  /** Whether plugins can be installed and removed from here (PLUGIN_INSTALL). */
  canInstall: boolean;
  /** Where plugins added by the administrator live, on the server. */
  folder: string | null;
  /** Whispmind runs in the desktop app, on this computer. */
  desktop: boolean;
}

type Values = Record<string, string | number | boolean | null>;

/** Lowercase, without accents, so that "integration" finds "Intégrations". */
const fold = foldText;

function matches(p: AdminPluginInfo, query: string) {
  const q = fold(query.trim());
  return !q || fold([p.name, p.id, p.summary ?? "", p.description, p.author ?? ""].join(" ")).includes(q);
}

/**
 * Reads again, after plugins changed, what shows them or what they offer: the list here, the plugins the pages load,
 * and what the assistant says of itself (to Administration › AI, and to whatever offers AI runs).
 */
export function refreshPluginData(qc: QueryClient) {
  return Promise.all([["admin", "plugins"], ["plugins"], AI_SERVICE_KEY, AI_INFO_KEY].map((queryKey) => qc.invalidateQueries({ queryKey })));
}

/**
 * Administration section: turn plugins on or off and fill in their settings. The setup assistant shows some of them
 * only (`only`) or all but some (`except`).
 */
export function PluginsAdmin({ only, except }: { only?: string[]; except?: string[] } = {}) {
  const qc = useQueryClient();
  const [query, setQuery] = useState("");
  const list = useQuery({
    queryKey: ["admin", "plugins"],
    queryFn: () => api<AdminPluginList>("/admin/plugins"),
  });
  // Pages load the blocks and code of plugins: they need the new list.
  const refresh = () => refreshPluginData(qc);
  const update = useMutation({
    mutationFn: ({ id, ...body }: { id: string; enabled?: boolean; values?: Values }) => api(`/admin/plugins/${id}`, { method: "PATCH", body }),
    onSettled: refresh,
  });
  // The setup assistant shows a few plugins only: installing them is for the Administration page.
  const manage = !only && !except;
  const canInstall = manage && !!list.data?.canInstall;
  const [notice, setNotice] = useState<string | null>(null);
  const install = useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return api<{ plugin: AdminPluginInfo; updated: boolean }>("/admin/plugins/install", { method: "POST", body: form });
    },
    onMutate: () => setNotice(null),
    onSuccess: ({ plugin, updated }) => {
      setQuery("");
      setNotice(t(updated ? "plugins.updated" : "plugins.installed", { name: plugin.name, version: plugin.version }));
    },
    onSettled: refresh,
  });
  const rescan = useMutation({
    mutationFn: () => api<{ added: string[]; updated: string[]; removed: string[] }>("/admin/plugins/rescan", { method: "POST" }),
    onMutate: () => setNotice(null),
    onSuccess: ({ added, updated, removed }) =>
      setNotice(
        added.length + updated.length + removed.length
          ? t("plugins.rescanDone", { added: added.length, updated: updated.length, removed: removed.length })
          : t("plugins.rescanNone"),
      ),
    onSettled: refresh,
  });
  const uninstall = useMutation({
    mutationFn: (p: AdminPluginInfo) => api(`/admin/plugins/${p.id}`, { method: "DELETE" }),
    onMutate: () => setNotice(null),
    onSuccess: (_, p) => setNotice(t("plugins.uninstalled", { name: p.name })),
    onSettled: refresh,
  });
  const busy = install.isPending || rescan.isPending || uninstall.isPending;
  const plugins = useMemo(() => (list.data?.plugins ?? []).filter((p) => (!only || only.includes(p.id)) && !except?.includes(p.id)), [list.data, only, except]);
  const shown = useMemo(() => plugins.filter((p) => matches(p, query)), [plugins, query]);
  // The plugin the address names (/admin/plugins#assistant): its row opens, once for each link followed there.
  const { hash, key } = useLocation();
  const named = manage ? plugins.find((p) => `#${p.id}` === hash)?.id : undefined;
  const [revealed, setRevealed] = useState<string | null>(null);
  const reveal = named && revealed !== key ? key : undefined;
  // A search could be hiding that row.
  useEffect(() => {
    if (reveal) setQuery("");
  }, [reveal]);

  return (
    <section>
      {/* In the setup assistant the step has its own title, and nothing is installed there. */}
      {manage && (
        <>
          <WithHelp about={t("admin.plugins")} more={<Rich text={t("plugins.help")} />} className="mb-1">
            <h2 className="text-lg font-semibold">{t("admin.plugins")}</h2>
          </WithHelp>
          <p className="mb-3 text-sm text-neutral-500">{t("plugins.line")}</p>
        </>
      )}
      {manage && list.data && (
        <div className="mb-4 rounded-lg border border-dashed border-neutral-300 p-3 dark:border-neutral-700" data-plugin-install>
          {!list.data.canInstall && (
            <p className="mb-2 text-sm text-neutral-500">
              <LineWithHelp about={t("plugins.install")} text={t("plugins.installOffLine")} more={t("plugins.installOff")} />
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {canInstall && (
              <Button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const [file] = await pickFiles(".zip,application/zip,application/x-zip-compressed");
                  if (file) install.mutate(file);
                }}
              >
                <PackagePlus size={16} aria-hidden />
                {install.isPending ? t("plugins.installing") : t("plugins.install")}
              </Button>
            )}
            <span className="inline-flex items-center">
              <Button type="button" variant="ghost" disabled={busy} onClick={() => rescan.mutate()}>
                <RefreshCw size={16} className={`shrink-0 ${rescan.isPending ? "animate-spin" : ""}`} aria-hidden />
                {t("plugins.rescan")}
              </Button>
              {list.data.folder && (
                <HelpSign about={t("plugins.rescan")}>
                  <span className="break-all">{t("plugins.folder", { folder: list.data.folder })}</span>
                  {list.data.desktop && <span className="mt-1.5 block">{t("plugins.folderDesktop")}</span>}
                </HelpSign>
              )}
            </span>
          </div>
          {notice && (
            <p role="status" className="mt-2 text-sm text-green-700 dark:text-green-500">
              {notice}
            </p>
          )}
          <ErrorText error={install.error ?? rescan.error ?? uninstall.error} />
        </div>
      )}
      <ErrorText error={update.error} />
      {plugins.length > 1 && (
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="relative min-w-0 flex-1 basis-56">
            <Search size={15} className="pointer-events-none absolute top-1/2 start-3 -translate-y-1/2 text-neutral-400" aria-hidden />
            <input
              type="search"
              data-dir-fixed
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && !forInputMethod(e.nativeEvent) && setQuery("")}
              placeholder={t("plugins.search")}
              aria-label={t("plugins.search")}
              className="w-full rounded-md border border-neutral-300 bg-white py-2 pe-8 ps-9 text-sm outline-none focus:border-neutral-500 dark:border-neutral-700 dark:bg-neutral-800 [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label={t("plugins.clearSearch")}
                title={t("plugins.clearSearch")}
                className="absolute top-1/2 end-2 -translate-y-1/2 rounded p-0.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600 dark:hover:bg-neutral-700"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <span className="shrink-0 text-sm text-neutral-500">
            {t("plugins.count", { enabled: plugins.filter((p) => p.enabled).length, count: plugins.length })}
          </span>
        </div>
      )}
      {shown.length > 0 && (
        // Cut at its corners, but not a part that scrolls: the button that saves a form stays at the edge of the window.
        <ul className="divide-y divide-neutral-200 overflow-clip rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
          {shown.map((p) => (
            <PluginRow
              key={p.id}
              plugin={p}
              // What AI runs may do is set on the Administration page (not in the setup assistant, which has no such section).
              related={
                manage && p.id === "assistant" ? (
                  <>
                    <Link
                      to={adminPath("ai")}
                      className="text-blue-600 hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center dark:text-blue-400"
                      data-ai-settings-link
                    >
                      {t("ai.admin.fromPlugin")}
                    </Link>
                    {p.enabled && <VoiceStatus queryKey={AI_SERVICE_KEY} />}
                  </>
                ) : undefined
              }
              below={manage && p.id === "assistant" && p.enabled ? (form) => <VoiceExtras queryKey={AI_SERVICE_KEY} saved={p.values} {...form} /> : undefined}
              reveal={p.id === named ? reveal : undefined}
              onRevealed={setRevealed}
              pending={update.isPending || busy}
              onUpdate={(body) => update.mutateAsync({ id: p.id, ...body })}
              onUninstall={canInstall && !p.builtin ? () => void askConfirm(t("plugins.confirmUninstall", { name: p.name }), { danger: true }).then((ok) => ok && uninstall.mutate(p)) : undefined}
            />
          ))}
        </ul>
      )}
      {list.data && !plugins.length && <p className="text-sm text-neutral-500">{t("plugins.none")}</p>}
      {plugins.length > 0 && !shown.length && <p className="py-2 text-sm text-neutral-500">{t("plugins.noMatch", { query: query.trim() })}</p>}
      {list.data?.broken.map((b) => (
        <p key={b.dir} className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {t("plugins.broken", { dir: b.dir, error: b.error })}
        </p>
      ))}
    </section>
  );
}

/** Round mark in front of a plugin: green check when on, grey dot when off, red when it failed. */
function StatusMark({ plugin: p }: { plugin: AdminPluginInfo }) {
  if (p.error) return <CircleAlert size={18} className="shrink-0 text-red-500" aria-label={t("plugins.error", { error: p.error })} />;
  if (p.enabled) return <CircleCheck size={18} className="shrink-0 text-green-600 dark:text-green-500" aria-label={t("plugins.enabled")} />;
  return (
    <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center" aria-label={t("plugins.disabled")} role="img">
      <span className="h-2.5 w-2.5 rounded-full bg-neutral-300 dark:bg-neutral-600" />
    </span>
  );
}

function PluginRow({
  plugin: p,
  pending,
  onUpdate,
  onUninstall,
  related,
  below,
  reveal,
  onRevealed,
}: {
  plugin: AdminPluginInfo;
  pending: boolean;
  onUpdate: (body: { enabled?: boolean; values?: Values }) => Promise<unknown>;
  /** Plugins added by the administrator can be removed. */
  onUninstall?: () => void;
  /** Where else this plugin is set up. */
  related?: ReactNode;
  /**
   * What stands below a setting (`at`, called `label`), if anything: `typed` are the changes not saved yet, `onChoose` fills
   * the setting in, or the one named `key`. It stays drawn while the row is closed, and is not `shown` then.
   */
  below?: (form: { at: string; label: string; shown: boolean; typed: Values; onChoose: (value: string, key?: string) => void }) => ReactNode;
  /** Set when the address names this plugin, to the key of the visit: the row opens and the page moves to it. */
  reveal?: string;
  onRevealed: (reveal: string) => void;
}) {
  const panelId = useId();
  // A plugin that failed opens by itself, so the error is not missed.
  const [open, setOpen] = useState(!!p.error);
  const row = useRef<HTMLLIElement>(null);
  /** The visit whose row the page still has to move to, once it is drawn open. */
  const [moveTo, setMoveTo] = useState<string | null>(null);
  useEffect(() => {
    if (!reveal) return;
    setOpen(true);
    setMoveTo(reveal);
    onRevealed(reveal);
  }, [reveal, onRevealed]);
  useEffect(() => {
    // Back and Forward show the page where it was left: the row is open then, and the page stays there.
    if (moveTo && !wasPutBack(moveTo)) row.current?.scrollIntoView?.({ block: "start" });
  }, [moveTo]);
  const [values, setValues] = useState<Values>({});
  const [saved, setSaved] = useState(false);
  const dirty = Object.keys(values).length > 0;
  const change = (key: string, value: Values[string]) => {
    setSaved(false);
    setValues((x) => ({ ...x, [key]: value }));
  };
  /**
   * For a saved secret this save would delete (a setting it is tied to changed, and no new one is typed): the label of
   * that setting. The server does the same (PluginManager.update).
   */
  const dropping = (s: PluginSetting): string | null => {
    const current = p.values[s.key];
    if (s.type !== "password" || !s.tiedTo || typeof current !== "object" || !current.set || values[s.key]) return null;
    const [changed] = changedTies(p.settings, s, p.values, { ...p.values, ...values });
    return changed === undefined ? null : (p.settings.find((x) => x.key === changed)?.label ?? changed);
  };
  const inShort = p.summary || p.description;
  const field = (s: PluginSetting) => (
    <Fragment key={s.key}>
      <SettingField
        setting={s}
        current={p.values[s.key]}
        value={values[s.key]}
        droppedBy={dropping(s)}
        // Of a plugin somebody added, until its author gives a `notice`: nobody else knows whether the help warns of something.
        whole={!p.builtin && s.notice === undefined}
        onChange={(v) => change(s.key, v)}
      />
      {below?.({ at: s.key, label: s.label, shown: open, typed: values, onChoose: (v, key = s.key) => change(key, v) })}
    </Fragment>
  );
  return (
    // The margin of the cards: moved to, the row is not left under the phone's top bar and the row of tabs.
    <li ref={row} aria-label={`Plugin ${p.name}`} data-plugin={p.id} className="scroll-mt-28 lg:scroll-mt-16">
      <div className="flex items-center gap-2 pe-3 sm:pe-4">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
          className="flex min-w-0 flex-1 items-center gap-3 py-3 ps-3 text-start hover:bg-neutral-50 sm:ps-4 dark:hover:bg-neutral-900"
        >
          <ChevronRight size={16} className={`shrink-0 text-neutral-400 transition-transform duration-150 ${open ? "rotate-[calc(90deg*var(--nt-dir))]" : ""}`} aria-hidden />
          <StatusMark plugin={p} />
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline gap-2">
              <span dir={dirFor(p.name)} className="truncate font-medium">{p.name}</span>
              <span className="hidden shrink-0 text-xs text-neutral-400 sm:inline">
                v{p.version}
                {p.builtin && ` · ${t("plugins.builtin")}`}
              </span>
            </span>
            {!open && (
              <span dir={dirFor(inShort)} className={`block text-sm text-neutral-500 ${p.summary ? "" : "truncate"}`}>
                {inShort}
              </span>
            )}
          </span>
          {p.settings.length > 0 && (
            <span className="hidden shrink-0 text-xs text-neutral-400 md:inline">{t("plugins.settingsCount", { count: p.settings.length })}</span>
          )}
        </button>
        <Toggle label={p.name} checked={p.enabled} disabled={pending} onChange={(enabled) => onUpdate({ enabled })} />
      </div>
      <div id={panelId} hidden={!open} className="px-4 pb-4 sm:ps-[74px]">
        <p dir={dirFor(inShort)} className="text-sm text-neutral-600 dark:text-neutral-400">
          {p.summary && p.description ? <LineWithHelp about={p.name} text={p.summary} more={linked(p.description)} /> : inShort}
        </p>
        {p.author && !p.builtin && <p className="mt-1 text-xs text-neutral-400">{p.author}</p>}
        {p.homepage && (
          <a href={p.homepage} target="_blank" rel="noopener noreferrer" className="text-xs break-all text-blue-600 hover:underline">
            {p.homepage}
          </a>
        )}
        {p.error && <p className="mt-2 text-sm text-red-600">{t("plugins.error", { error: p.error })}</p>}
        {related && <p className="mt-2 text-sm">{related}</p>}
        {p.settings.length > 0 && (
          <form
            className="mt-3 space-y-3 rounded-md bg-neutral-50 p-3 dark:bg-neutral-900 [&_:is(input,select,button)]:scroll-mb-16"
            // What the keyboard goes to comes to stand above the bar with the button: for the browser, it was in sight behind that.
            onFocus={(e) => (dirty || saved) && e.target.matches(":focus-visible") && e.target.scrollIntoView({ block: "nearest" })}
            onSubmit={async (e) => {
              e.preventDefault();
              // An empty password field keeps the saved password.
              const sent = Object.fromEntries(
                Object.entries(values).filter(([k, v]) => !(v === "" && p.settings.find((s) => s.key === k)?.type === "password")),
              );
              await onUpdate({ values: sent });
              setValues({});
              setSaved(true);
            }}
          >
            {sectionsOf(p.settings).map(({ first, usual, rare }, i) => (
              <Fragment key={first.key}>
                {first.section && (
                  <div className={i ? "mt-6 border-t border-neutral-200 pt-4 dark:border-neutral-800" : ""}>
                    <h3 dir={dirFor(first.section)} className="text-base font-semibold">
                      {first.section}
                    </h3>
                    {first.sectionLine && (
                      <p dir={dirFor(first.sectionLine)} className="text-xs text-neutral-500">
                        {first.sectionLine}
                      </p>
                    )}
                  </div>
                )}
                {usual.map(field)}
                {rare.length > 0 && (
                  <MoreSettings count={rare.length} set={rare.filter((s) => isSet(s, p.values[s.key])).length} opened={rare.some((s) => dropping(s) !== null)}>
                    {rare.map(field)}
                  </MoreSettings>
                )}
              </Fragment>
            ))}
            {/* A long form is saved from wherever one is in it: in sight while there is something to save, and to say that it was. */}
            <div
              className={`flex items-center gap-3 ${dirty || saved ? "sticky bottom-0 z-10 -mx-3 -mb-3 rounded-b-md border-t border-neutral-200 bg-neutral-50 px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] dark:border-neutral-800 dark:bg-neutral-900" : ""}`}
              data-save-settings
            >
              <Button type="submit" disabled={!dirty || pending}>
                {t("plugins.saveSettings")}
              </Button>
              {saved && !dirty && <span className="text-sm text-green-600">{t("common.saved")}</span>}
            </div>
          </form>
        )}
        {onUninstall && (
          <Button type="button" variant="danger" className="mt-3 -ms-3" disabled={pending} onClick={onUninstall}>
            <Trash2 size={15} aria-hidden />
            {t("plugins.uninstall")}
          </Button>
        )}
      </div>
    </li>
  );
}

/** Whether somebody filled a setting in, or changed it from what it is at first. */
const isSet = (s: PluginSetting, value: AdminPluginInfo["values"][string] | null | undefined) =>
  typeof value === "object" ? !!value?.set : value !== undefined && value !== "" && value !== (s.default ?? false);

/** On/off switch, a real checkbox underneath so that keyboards and screen readers know it. */
function Toggle({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="relative inline-flex shrink-0 cursor-pointer items-center" title={checked ? t("plugins.enabled") : t("plugins.disabled")}>
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="h-5 w-9 rounded-full bg-neutral-300 transition-colors peer-checked:bg-green-600 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 peer-focus-visible:ring-offset-2 peer-disabled:opacity-60 dark:bg-neutral-700 dark:peer-checked:bg-green-600 dark:peer-focus-visible:ring-offset-neutral-950" />
      <span className="pointer-events-none absolute top-0.5 start-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform peer-checked:translate-x-[calc(1rem*var(--nt-dir))]" />
    </label>
  );
}

const input =
  "w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-neutral-500 dark:border-neutral-700 dark:bg-neutral-800";

export function SettingField({
  setting: s,
  current,
  value,
  droppedBy,
  whole,
  onChange,
}: {
  setting: PluginSetting;
  current: AdminPluginInfo["values"][string] | undefined;
  value: string | number | boolean | null | undefined;
  /** A saved password the save would delete: the label of the setting it is tied to that changed. */
  droppedBy?: string | null;
  /** Shows the help as it is: nothing of it goes behind the help sign. */
  whole?: boolean;
  onChange: (v: string | number | boolean | null) => void;
}) {
  const id = useId();
  // With a `line`, that is all there is in sight. Without one, what the plugins of before have: the help, or its first sentence and the notice.
  const split: ReturnType<typeof splitHelp> = whole ? { line: s.help ?? "" } : splitHelp(s.help ?? "");
  const help = s.line ?? [split.line, s.notice].filter(Boolean).join(" ");
  const more = s.line === undefined ? split.more : [s.help, s.notice].filter((text) => text?.trim()).join(" ");
  if (s.type === "boolean")
    return (
      <CheckSetting
        small
        className="[overflow-wrap:anywhere]"
        label={s.label}
        help={help}
        more={more ? linked(more) : undefined}
        checked={(value ?? current) === true}
        onChange={(e) => onChange(e.target.checked)}
      />
    );
  // Emptied (null): shown empty until it is saved, when the default comes back; only one not touched shows what is saved.
  const shown = value === undefined ? (typeof current === "object" ? "" : (current ?? "")) : (value ?? "");
  const passwordSet = s.type === "password" && typeof current === "object" && current?.set && !droppedBy;
  // The label is around the field, or around the name alone where the help sign follows: that must not be in a label. Either way the field
  // is called by its name alone, and the text below it is its description.
  const Around = more ? "div" : "label";
  const said = {
    "aria-labelledby": more ? undefined : `${id}-name`,
    "aria-describedby": [droppedBy && `${id}-dropped`, help && `${id}-help`].filter(Boolean).join(" ") || undefined,
  };
  return (
    <Around className="block text-sm">
      {more ? (
        <WithHelp about={s.label} more={linked(more)} className="mb-1">
          <label htmlFor={id} dir={dirFor(s.label)} className="font-medium">
            {s.label}
          </label>
        </WithHelp>
      ) : (
        <span id={`${id}-name`} dir={dirFor(s.label)} className="mb-1 block font-medium">{s.label}</span>
      )}
      {s.type === "select" ? (
        <select id={id} {...said} className={input} value={String(shown)} onChange={(e) => onChange(e.target.value)}>
          {s.options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          {...said}
          className={input}
          type={s.type === "password" ? "password" : s.type === "number" ? "number" : "text"}
          min={s.min}
          max={s.max}
          // A price has decimals: without this, the form refuses them.
          step={s.type === "number" ? "any" : undefined}
          value={String(shown)}
          placeholder={passwordSet ? `•••••••• (${t("plugins.passwordKept")})` : s.placeholder}
          autoComplete={s.type === "password" ? "new-password" : undefined}
          onChange={(e) => onChange(s.type === "number" ? (e.target.value === "" ? null : Number(e.target.value)) : e.target.value)}
        />
      )}
      {droppedBy && (
        <span id={`${id}-dropped`} className="mt-1 block text-xs text-amber-700 dark:text-amber-400" data-secret-dropped>
          {t("plugins.passwordDropped", { setting: droppedBy, secret: s.label })}
        </span>
      )}
      {help && (
        <span id={`${id}-help`} className="mt-1 block text-xs text-neutral-500 [overflow-wrap:anywhere]">
          {help}
        </span>
      )}
    </Around>
  );
}
