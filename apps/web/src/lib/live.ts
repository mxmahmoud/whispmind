import { useEffect } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { keys } from "./queries";

type LiveEvent = { type: "pages"; workspaceId: string } | { type: "access" } | { type: "page"; pageId: string } | { type: "ai_run"; runId: string };

/** Query keys of AI runs: every list of runs starts with AI_RUNS_KEY, and one run is aiRunKey(id). */
export const AI_RUNS_KEY = ["ai-runs"] as const;
export const aiRunKey = (runId: string) => ["ai-run", runId] as const;
/**
 * The window event an AI run's progress also sends, for code outside React Query (plugins): detail { runId }, or
 * { runId: null } after a lost connection (any run may have moved on).
 */
export const AI_RUN_EVENT = "whispmind:ai-run";

/** Refetches what a page added, moved, shared or trashed by someone else changes, in one space or in all. */
export const refreshTree = (qc: QueryClient, workspaceId?: string) =>
  Promise.all([
    qc.invalidateQueries({ queryKey: workspaceId ? keys.pages(workspaceId) : ["pages"] }),
    qc.invalidateQueries({ queryKey: keys.shared }),
    qc.invalidateQueries({ queryKey: keys.favorites }),
    qc.invalidateQueries({ queryKey: ["trash"] }),
    qc.invalidateQueries({ queryKey: ["library"] }),
    qc.invalidateQueries({ queryKey: ["graph"] }),
    // The page that opens at start may be the one trashed, or no longer shared.
    qc.invalidateQueries({ queryKey: keys.home }),
  ]);

/** Refetches a page changed elsewhere, open as a page, as a row with its properties, or as a database. */
export const refreshPage = (qc: QueryClient, pageId: string) =>
  Promise.all([
    qc.invalidateQueries({ queryKey: keys.page(pageId) }),
    qc.invalidateQueries({ queryKey: ["database-row", pageId] }),
    qc.invalidateQueries({ queryKey: ["database", pageId] }),
  ]);

/**
 * Listens to the server for changes made by others (a page added to a shared space, a new share…) and refetches
 * what they change, so the sidebar is up to date without reloading. Also the progress of the person's AI runs.
 */
export function useLiveEvents(signedIn: boolean) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!signedIn || typeof EventSource === "undefined") return;
    const source = new EventSource("/api/events");
    const refreshRuns = (runId?: string) =>
      Promise.all([qc.invalidateQueries({ queryKey: runId ? aiRunKey(runId) : ["ai-run"] }), qc.invalidateQueries({ queryKey: AI_RUNS_KEY })]);
    let opened = false;
    source.onopen = () => {
      // After a lost connection, catch up on what was missed meanwhile.
      if (opened) {
        void Promise.all([refreshTree(qc), qc.invalidateQueries({ queryKey: keys.workspaces }), refreshRuns()]);
        window.dispatchEvent(new CustomEvent(AI_RUN_EVENT, { detail: { runId: null } }));
      }
      opened = true;
    };
    source.onmessage = (e) => {
      const event = JSON.parse(e.data) as LiveEvent;
      if (event.type === "pages") void refreshTree(qc, event.workspaceId);
      // Locked or unlocked elsewhere, or a suggested change applied: the page, row or database is shown as it is now.
      else if (event.type === "page") void refreshPage(qc, event.pageId);
      // An AI run moved on: what shows it reads it again.
      else if (event.type === "ai_run") {
        void refreshRuns(event.runId);
        window.dispatchEvent(new CustomEvent(AI_RUN_EVENT, { detail: { runId: event.runId } }));
      }
      // The person's access changed: also what they may do with the page that is open.
      else void Promise.all([qc.invalidateQueries({ queryKey: keys.workspaces }), refreshTree(qc), qc.invalidateQueries({ queryKey: ["page"] })]);
    };
    return () => source.close();
  }, [signedIn, qc]);
}
