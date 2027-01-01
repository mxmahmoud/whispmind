import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, ExternalLink } from "lucide-react";
import {
  formatMoment,
  t,
  type NotionImportDetail,
  type NotionImportJob,
  type NotionImportReport,
  type NotionImportStatus,
} from "@whispmind/shared";
import { api } from "../lib/api";
import { useRefreshPages, useWorkspaces } from "../lib/queries";
import { workspaceName } from "../lib/labels";
import { IMPORT_COUNTS, importCompletion, importPhase, importOutcome, importDetail, importDetails, importReportCsv } from "../lib/notion-report";
import { OwnWordsTick } from "./OwnWords";
import { CheckSetting, LineWithHelp, WithHelp } from "./HelpSign";
import { Button, ErrorText, Field, Rich, Select } from "./ui";
import { askConfirm } from "../lib/confirm";

/** Import from Notion, in "My account". */
export function NotionImport() {
  const workspaces = useWorkspaces();
  const editable = (workspaces.data ?? []).filter((w) => w.role === "owner" || w.role === "editor");
  const [chosen, setChosen] = useState("");
  const workspaceId = chosen || editable[0]?.id || "";
  const [token, setToken] = useState("");
  const [newToken, setNewToken] = useState(false);
  const [refresh, setRefresh] = useState(false);
  const [own, setOwn] = useState(false);
  const qc = useQueryClient();
  const refreshPages = useRefreshPages();

  const status = useQuery({
    queryKey: ["notion-import", workspaceId],
    queryFn: () => api<NotionImportStatus>(`/import/notion?workspaceId=${workspaceId}`),
    enabled: !!workspaceId,
    // Follows the job while it runs.
    refetchInterval: (q) => (q.state.data?.job?.status === "running" ? 1000 : false),
  });
  const job = status.data?.job ?? null;
  const running = job?.status === "running";

  // The sidebar shows the imported pages once the job is over.
  useEffect(() => {
    if (job && job.status !== "running") void refreshPages();
  }, [job?.status, job?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = useMutation({
    mutationFn: (withToken: boolean) =>
      api<{ job: NotionImportJob }>(`/import/notion`, {
        method: "POST",
        body: { workspaceId, ...(withToken ? { token: token.trim() } : {}), ...(refresh && !withToken ? { refresh: true } : {}), ...(own ? { own } : {}) },
      }),
    onSuccess: ({ job }) => {
      setToken("");
      setNewToken(false);
      setRefresh(false);
      setOwn(false);
      // The new job shows at once, in place of the last one.
      qc.setQueryData<NotionImportStatus>(["notion-import", workspaceId], (old) => ({ connected: true, lastImportAt: old?.lastImportAt ?? null, job, releasable: old?.releasable ?? null }));
      return qc.invalidateQueries({ queryKey: ["notion-import", workspaceId] });
    },
  });
  const release = useMutation({
    mutationFn: (expected: number) =>
      api<{ released: number }>(`/import/notion/release`, { method: "POST", body: { workspaceId, expected } }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["notion-import", workspaceId] }),
  });
  const forget = useMutation({
    mutationFn: () => api(`/import/notion/connection?workspaceId=${workspaceId}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notion-import", workspaceId] }),
  });

  if (workspaces.isLoading) return null;
  const askToken = !status.data?.connected || newToken;
  const releasable = status.data?.releasable ?? 0;

  return (
    <div id="notion" className="space-y-6 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800">
      <div>
        <WithHelp
          about={t("notion.title")}
          more={
            <>
              <span className="mb-1.5 block">{t("notion.introMore")}</span>
              {t("notion.limitsMore")}
            </>
          }
          className="mb-1"
        >
          <h3 className="font-semibold">{t("notion.title")}</h3>
        </WithHelp>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">{t("notion.intro")}</p>
      </div>

      {editable.length === 0 ? (
        <p className="text-neutral-500">{t("notion.noSpace")}</p>
      ) : (
        <>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">{t("notion.space")}</span>
            <Select value={workspaceId} onChange={(e) => { setChosen(e.target.value); release.reset(); }} disabled={running}>
              {editable.map((w) => (
                <option key={w.id} value={w.id}>
                  {workspaceName(w)}
                </option>
              ))}
            </Select>
          </label>

          {askToken && (
            <section className="space-y-3">
              <h4 className="text-sm font-semibold">{t("notion.howTo")}</h4>
              <ol className="list-decimal space-y-1.5 ps-5 text-sm text-neutral-700 dark:text-neutral-300">
                {(["notion.step1", "notion.step2", "notion.step3", "notion.step4"] as const).map((k) => (
                  <li key={k}>
                    <Rich text={t(k)} />
                  </li>
                ))}
              </ol>
              <a
                href="https://www.notion.so/profile/integrations"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm text-blue-600 hover:underline dark:text-blue-400"
              >
                {t("notion.openIntegrations")} <ExternalLink size={13} />
              </a>
            </section>
          )}

          <section className="space-y-3">
            {askToken ? (
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (token.trim()) start.mutate(true);
                }}
              >
                <Field
                  label={t("notion.token")}
                  type="password"
                  autoComplete="off"
                  dir="ltr" data-dir-fixed placeholder="ntn_…"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
                <p className="text-xs text-neutral-500">{t("notion.tokenHelp")}</p>
                <OwnWordsTick checked={own} onChange={setOwn} disabled={running} />
                <div className="flex gap-2">
                  <Button type="submit" disabled={running || start.isPending || token.trim().length < 10}>
                    {t("notion.start")}
                  </Button>
                  {newToken && (
                    <Button type="button" variant="ghost" onClick={() => setNewToken(false)}>
                      {t("common.cancel")}
                    </Button>
                  )}
                </div>
              </form>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-neutral-600 dark:text-neutral-400">
                  {t("notion.connected")}{" "}
                  {status.data?.lastImportAt &&
                    t("notion.lastImport", {
                      date: formatMoment(status.data.lastImportAt),
                    })}
                </p>
                <p className="text-sm text-neutral-500">
                  <LineWithHelp about={t("notion.again")} text={t("notion.againHelp")} more={t("notion.againMore")} />
                </p>
                <CheckSetting
                  small
                  plain
                  label={t("notion.refresh")}
                  help={t("notion.refreshHelp")}
                  more={t("notion.refreshMore")}
                  checked={refresh}
                  disabled={running}
                  onChange={(e) => setRefresh(e.target.checked)}
                />
                <OwnWordsTick checked={own} onChange={setOwn} disabled={running} />
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => start.mutate(false)} disabled={running || start.isPending}>
                    {t("notion.again")}
                  </Button>
                  <Button variant="ghost" onClick={() => setNewToken(true)} disabled={running}>
                    {t("notion.changeToken")}
                  </Button>
                  <Button variant="ghost" onClick={() => void askConfirm(t("notion.confirmForget"), { danger: true }).then((ok) => ok && forget.mutate())} disabled={running}>
                    {t("notion.forget")}
                  </Button>
                </div>
              </div>
            )}
            <ErrorText error={start.error ?? forget.error ?? status.error} />
          </section>

          {(releasable > 0 || release.isSuccess) && (
            <section className="space-y-2 text-sm">
              {releasable > 0 && (
                <>
                  <p className="text-neutral-600 dark:text-neutral-400">{t("notion.releaseHelp", { count: releasable })}</p>
                  <Button
                    variant="ghost"
                    disabled={running || release.isPending}
                    onClick={() => void askConfirm(t("notion.confirmRelease", { count: releasable })).then((ok) => ok && release.mutate(releasable))}
                  >
                    {t("notion.release")}
                  </Button>
                </>
              )}
              {release.data && <p className="text-neutral-500">{t("notion.released", { count: release.data.released })}</p>}
              <ErrorText error={release.error} />
            </section>
          )}

          {job && !start.isPending && <JobView job={job} />}

          <p className="border-t border-neutral-200 pt-6 text-sm text-neutral-500 dark:border-neutral-800">{t("notion.limits")}</p>
        </>
      )}
    </div>
  );
}

function JobView({ job }: { job: NotionImportJob }) {
  const r = job.report;
  const counts = IMPORT_COUNTS.filter((k) => r[k] > 0 || k === "pages");
  const notes = Object.entries(r.notes).filter(([, count]) => count > 0);
  // Reports of an older server have counts only.
  const hasDetails = notes.some(([kind]) => importDetails(r, kind).length > 0);
  return (
    <section className="space-y-4 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800" aria-live="polite">
      {job.status === "running" ? (
        <div className="space-y-2">
          <p className="text-sm font-medium">{importPhase(job.phase)}</p>
          <div className="h-1.5 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
            <div
              className="h-full rounded-full bg-blue-500 transition-all"
              style={{ width: job.total ? `${Math.min(100, Math.round((job.done / job.total) * 100))}%` : "5%" }}
            />
          </div>
          {job.total > 0 && <p className="text-xs tabular-nums text-neutral-500">{t("notion.phase.progress", { done: job.done, total: job.total })}</p>}
          <p className="text-xs text-neutral-500">{t("notion.running")}</p>
        </div>
      ) : job.status === "failed" ? (
        <p className="text-sm text-red-600 dark:text-red-400">{t("notion.failed", { error: job.error ?? "" })}</p>
      ) : (
        <p className="text-sm font-medium">{t(importCompletion(r))}</p>
      )}
      <p className="text-sm text-neutral-600 dark:text-neutral-400">{counts.map((k) => t(`notion.count.${k}`, { count: r[k] })).join(" · ")}</p>
      {(notes.length > 0 || r.formulas.length > 0) && job.status !== "running" && (
        <button
          type="button"
          onClick={() => downloadReport(r)}
          className="inline-flex items-center gap-1 text-sm text-blue-600 hover:underline dark:text-blue-400"
        >
          <Download size={14} /> {t("notion.details.download")}
        </button>
      )}
      {notes.length > 0 && (
        <div>
          <WithHelp about={t("notion.notesTitle")} more={hasDetails && t("notion.details.helpMore")} className="mb-1">
            <h3 className="text-sm font-semibold">{t("notion.notesTitle")}</h3>
          </WithHelp>
          {hasDetails && <p className="mb-1 text-xs text-neutral-500">{t("notion.details.help")}</p>}
          <ul className="space-y-0.5 text-sm text-neutral-600 dark:text-neutral-400">
            {notes.map(([kind, n]) => {
              const details = importDetails(r, kind);
              const label = `${importOutcome(kind)} (${n})`;
              const coverage = details.length < n ? t("notion.details.listed", { listed: details.length, total: n }) : "";
              return (
                <li key={kind}>
                  {details.length ? (
                    <details>
                      <summary className="cursor-pointer hover:text-neutral-900 dark:hover:text-neutral-100">{label}{coverage && <span className="ms-1 text-xs text-neutral-500">· {coverage}</span>}</summary>
                      <DetailList kind={kind} details={details} more={n - details.length} />
                    </details>
                  ) : (
                    <span className="block ps-4">{label} <span className="text-xs text-neutral-500">· {coverage}</span></span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {r.formulas.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-semibold">{t("notion.formulasTitle")}</h3>
          <p className="mb-1 text-xs text-neutral-500">{t("notion.formulasHelp")}</p>
          <ul className="list-disc space-y-0.5 ps-5 text-sm text-neutral-600 dark:text-neutral-400">
            {r.formulas.map((f) => (
              <li key={`${f.database}/${f.name}`}>
                {f.database} › {f.name}
                {f.url && (
                  <>
                    {" "}
                    <NotionLink url={f.url} />
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function NotionLink({ url }: { url: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-0.5 whitespace-nowrap text-xs text-blue-600 hover:underline dark:text-blue-400"
    >
      {t("notion.details.open")} <ExternalLink size={11} />
    </a>
  );
}

/** Bounded details, with source links only where available. */
function DetailList({ kind, details, more }: { kind: string; details: NotionImportDetail[]; more: number }) {
  return (
    <ul className="mb-2 ms-1.5 mt-1 max-h-72 space-y-1 overflow-y-auto border-s border-neutral-200 ps-3 dark:border-neutral-800">
      {details.map((d, i) => (
        <li key={i} className="flex flex-wrap items-baseline gap-x-2 break-words">
          <span className="text-neutral-800 dark:text-neutral-200">
            {d.where}
            {d.item && (
              <>
                {" › "}
                <span className="font-medium">{d.item}</span>
              </>
            )}
          </span>
          {d.info && <span className="min-w-0 break-all text-xs text-neutral-500">{importDetail(d.info, kind)}</span>}
          {d.url && <NotionLink url={d.url} />}
        </li>
      ))}
      {more > 0 && <li className="text-xs text-neutral-500">{t("notion.details.more", { count: more })}</li>}
    </ul>
  );
}

/** The report as a CSV file, to go through what to check in Notion (in a spreadsheet, it can be ticked off line by line). */
function downloadReport(r: NotionImportReport) {
  const csv = importReportCsv(r);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = "notion-import.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
