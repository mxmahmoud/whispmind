import { useState } from "react";
import { PAGE_DELETED, TRASH_AT_ONCE_MAX, type InTrash, type TrashResult } from "@whispmind/shared";
import { api, ApiError } from "./api";
import { showAlert } from "./confirm";
import { saysGone } from "./liveDocument";
import { inTrash, useRefreshPages } from "./queries";

/**
 * Why there is nothing where something leads: it is in the trash, it was deleted for good, or that can't be said, as for whatever isn't
 * shared with this person.
 */
export type Gone = InTrash | "deleted" | "unknown";

/** Null after any failure but the server's word that there is nothing for this person. */
export function goneOf(error: unknown): Gone | null {
  if (!saysGone(error)) return null;
  return inTrash(error) ?? ((error as ApiError).code === PAGE_DELETED ? "deleted" : "unknown");
}

/** Restores entries of the trash, or deletes them for good, in as many requests as it takes. */
export async function changeTrash(what: "restore" | "delete", ids: readonly string[]): Promise<TrashResult> {
  const all: TrashResult = { done: 0, failed: [] };
  for (let i = 0; i < ids.length; i += TRASH_AT_ONCE_MAX) {
    const { done, failed } = await api<TrashResult>(`/trash/${what}`, { method: "POST", body: { ids: ids.slice(i, i + TRASH_AT_ONCE_MAX) } });
    all.done += done;
    all.failed.push(...failed);
  }
  return all;
}

/** Restores pages where something leads to them. All that does is a link again by itself; why one stays in the trash is said. */
export function useRestore() {
  const refresh = useRefreshPages();
  const [busy, setBusy] = useState(false);
  const restore = async (ids: string[]) => {
    setBusy(true);
    try {
      const { failed } = await changeTrash("restore", [...new Set(ids)]);
      if (failed.length) void showAlert([...new Set(failed.map(({ reason }) => reason))].join("\n"));
    } catch (err) {
      void showAlert(err instanceof Error ? err.message : String(err));
    }
    await refresh();
    setBusy(false);
  };
  return { restore, busy };
}
