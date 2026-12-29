import { useState } from "react";
import { listText, t } from "@whispmind/shared";
import { OwnWordsTick } from "../components/OwnWords";
import { Button, ErrorText, Modal } from "../components/ui";
import { api } from "../lib/api";
import { showAlert } from "../lib/confirm";

/** Asks for a CSV file, in the browser's own dialog. */
export function pickCsv(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".csv,text/csv,text/plain";
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

/** Adds the rows of a CSV file to the database, once the person has said whether they wrote them: the file doesn't tell. */
export function CsvImportDialog({ databaseId, file, onImported, onClose }: { databaseId: string; file: File; onImported: () => void; onClose: () => void }) {
  const [own, setOwn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ imported: number; createdColumns: string[]; ignoredColumns: string[] }>(`/databases/${databaseId}/import`, {
        method: "POST",
        body: { csv: await file.text(), ...(own ? { own } : {}) },
      });
      const lines = [t("import.done", { count: res.imported })];
      if (res.createdColumns.length) lines.push(t("import.created", { names: listText(res.createdColumns) }));
      if (res.ignoredColumns.length) lines.push(t("import.ignored", { names: listText(res.ignoredColumns) }));
      onClose();
      onImported();
      void showAlert(lines.join("\n"));
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };
  return (
    <Modal title={t("import.title", { name: file.name })} onClose={onClose}>
      <div className="space-y-4" data-csv-import>
        <OwnWordsTick checked={own} onChange={setOwn} disabled={busy} />
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="button" onClick={() => void start()} disabled={busy}>
            {t("fileImport.start")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
