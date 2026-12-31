import { useEffect, useRef } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { tellBack } from "./api";
import { askAgainIn, askSession, leaveSession } from "./askServer";
import { keys, pagesChanged, trashChanged } from "./queries";
import { useSession } from "./session";

type LiveEvent = { type: "pages"; workspaceId: string } | { type: "access" } | { type: "page"; pageId: string } | { type: "trash"; pageIds: string[] | null } | { type: "ai_run"; runId: string };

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
    pagesChanged(qc, pageId),
    qc.invalidateQueries({ queryKey: ["database-row", pageId] }),
    qc.invalidateQueries({ queryKey: ["database", pageId] }),
  ]);

/**
 * Listens to the server for changes made by others (a page added to a shared space, a new share…) and refetches
 * what they change, so the sidebar is up to date without reloading. Also the progress of the person's AI runs.
 *
 * Every tab has this line, also one that shows no document with a connection of its own, and the server ends it when the
 * person signs out. So this is also where a tab learns that nobody is signed in any more, or somebody else.
 */
export function useLiveEvents(signedIn: boolean) {
  const qc = useQueryClient();
  const { user, refresh } = useSession();
  const userId = user?.id;
  const now = useRef(refresh);
  now.current = refresh;
  useEffect(() => {
    if (!signedIn || typeof EventSource === "undefined") return;
    let line: EventSource;
    /** Nothing is missed when the line opens at the first try: the app has just read everything. */
    let first = true;
    let stopped = false;
    let timer: number | undefined;
    /** How often it has asked since the line was open. */
    let asked = 0;
    /** Counts the times the line has opened and closed: what goes on asking while it is open belongs to one of them. */
    let turn = 0;

    const refreshRuns = (runId?: string) =>
      Promise.all([qc.invalidateQueries({ queryKey: runId ? aiRunKey(runId) : ["ai-run"] }), qc.invalidateQueries({ queryKey: AI_RUNS_KEY })]);
    /** Leaves with all the app holds when the person is no longer signed in here. */
    const findOut = async () => {
      const is = await askSession(userId);
      if (!stopped && (is === "signedOut" || is === "someoneElse")) leaveSession(is, now.current);
      return is;
    };
    const askAndOpen = async () => {
      const is = await findOut();
      if (stopped) return;
      if (is === "in") open();
      else if (is === "unknown") refused();
    };
    /** The browser has given the line up. It asks at once the first time, then less and less often. */
    const refused = () => {
      if (asked++) timer = window.setTimeout(() => void askAndOpen(), askAgainIn(asked - 1));
      else void askAndOpen();
    };
    /** The line has opened, or closed: whatever still asks because of the time before asks no more. */
    const nextTurn = () => {
      window.clearTimeout(timer);
      return ++turn;
    };
    /**
     * Asks who it is until there is an answer, as often as a refused line is tried again, for as long as the line stays
     * open: nothing else may come to say it, and the tab would go on as the person before.
     */
    const findOutWhileOpen = async (mine: number, tries = 1) => {
      if ((await findOut()) !== "unknown" || stopped || mine !== turn) return;
      timer = window.setTimeout(() => void findOutWhileOpen(mine, tries + 1), askAgainIn(tries));
    };
    const onOpen = () => {
      asked = 0;
      const mine = nextTurn();
      // After a lost connection, or one that didn't come about at first, catch up on what was missed meanwhile. Somebody
      // else may have signed in.
      if (!first) {
        void Promise.all([refreshTree(qc), qc.invalidateQueries({ queryKey: keys.workspaces }), refreshRuns()]);
        window.dispatchEvent(new CustomEvent(AI_RUN_EVENT, { detail: { runId: null } }));
        void findOutWhileOpen(mine);
        tellBack();
      }
      first = false;
    };
    const onMessage = (e: MessageEvent<string>) => {
      const event = JSON.parse(e.data) as LiveEvent;
      if (event.type === "pages") void refreshTree(qc, event.workspaceId);
      // Given another title or icon, locked or unlocked elsewhere, or a suggested change applied: the page, row or database is
      // shown as it is now. A title that is being typed here stays (pageText.ts).
      else if (event.type === "page") void refreshPage(qc, event.pageId);
      // In the trash, out of it again, or gone from there: what leads to it says so, or is a link again.
      else if (event.type === "trash") void trashChanged(qc, event.pageIds);
      // An AI run moved on: what shows it reads it again.
      else if (event.type === "ai_run") {
        void refreshRuns(event.runId);
        window.dispatchEvent(new CustomEvent(AI_RUN_EVENT, { detail: { runId: event.runId } }));
      }
      // The person's access changed: also what they may do with the page that is open.
      else void Promise.all([qc.invalidateQueries({ queryKey: keys.workspaces }), refreshTree(qc), pagesChanged(qc)]);
    };
    const open = () => {
      line = new EventSource("/api/events");
      line.onopen = onOpen;
      line.onmessage = onMessage;
      // Cut off, it is connected again by the browser. Answered with a refusal, as after a sign-out or by a proxy whose
      // server is starting again, it is not.
      line.onerror = () => {
        first = false;
        nextTurn();
        if (line.readyState === EventSource.CLOSED) refused();
      };
    };
    open();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      line.close();
    };
  }, [signedIn, userId, qc]);
}
