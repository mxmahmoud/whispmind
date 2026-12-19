import { t, type MessageKey } from "@whispmind/shared";
import { api } from "./api";
import { askConfirm, showAlert } from "./confirm";

/**
 * Deletes an attached file for good, after asking: the stored file, and what shows it in `pageId` (its blocks, its
 * file cells), which the server takes out. Refused while anything else shows it: the server's message says where.
 * Resolves true once deleted.
 */
export async function deleteFile(id: string, pageId: string, ask: { name?: string | null; confirm: MessageKey }): Promise<boolean> {
  const name =
    ask.name ||
    (await api<{ attachment: { filename: string } }>(`/attachments/${encodeURIComponent(id)}/info`).then(
      (r) => r.attachment.filename,
      () => "",
    ));
  if (!(await askConfirm(t(ask.confirm, { name: name || "…" }), { danger: true, confirmLabel: t("block.deleteFile") }))) return false;
  try {
    await api(`/attachments/${encodeURIComponent(id)}?page=${encodeURIComponent(pageId)}`, { method: "DELETE" });
    return true;
  } catch (err) {
    void showAlert(err instanceof Error ? err.message : String(err));
    return false;
  }
}
