import { CloudOff, RefreshCw, TriangleAlert, X } from "lucide-react";
import { t } from "@whispmind/shared";
import { useOnline } from "../lib/api";
import { dismissFailures, useOfflineQueue } from "../lib/offline";

const failedWords = (failures: readonly string[]) => t("offline.failed", { count: failures.length });
const offlineWords = (pending: number) => (pending ? t("offline.pending", { count: pending }) : t("offline.label"));

/** The state in words alone: in the menu of a page whose header has no room for them. */
export function SyncWords() {
  const online = useOnline();
  const { pending, failures } = useOfflineQueue();
  const words = failures.length ? failedWords(failures) : !online ? offlineWords(pending) : pending ? t("offline.syncing") : null;
  return words && <p>{words}</p>;
}

/**
 * Connection state of the app: offline, changes waiting to be sent, or changes the server refused.
 * Shows nothing while everything is saved. `short`: in a page's header, where its icon alone is seen when there is no room for
 * the words (the page's menu has them then).
 */
export function SyncStatus({ className = "", short = false }: { className?: string; short?: boolean }) {
  const online = useOnline();
  const { pending, failures } = useOfflineQueue();
  const pill = `flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs ${className}`;
  const words = (text: string) => <span {...(short && { className: "@max-[64rem]:sr-only", "data-or-in-menu": "sync" })}>{text}</span>;
  if (failures.length) {
    return (
      <span role="status" data-sync-status className={`${pill} bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300`} title={failures.join("\n")}>
        <TriangleAlert size={13} /> {words(failedWords(failures))}
        <button onClick={dismissFailures} aria-label={t("common.close")} className="-me-1 rounded-full p-0.5 hover:bg-red-100 dark:hover:bg-red-900">
          <X size={12} />
        </button>
      </span>
    );
  }
  if (!online) {
    return (
      <span role="status" data-sync-status className={`${pill} bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300`} title={t("offline.help")}>
        <CloudOff size={13} /> {words(offlineWords(pending))}
      </span>
    );
  }
  if (pending) {
    return (
      <span role="status" data-sync-status className={`${pill} bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300`}>
        <RefreshCw size={13} className="animate-spin" /> {words(t("offline.syncing"))}
      </span>
    );
  }
  return null;
}
