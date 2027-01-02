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

/** The text of a CSV file. Spreadsheets on Windows and many banks write windows-1252, in which an "ü" is no UTF-8 (on the server: decode in ai-web.ts). */
export function csvText(bytes: ArrayBuffer): string {
  const [first, second] = new Uint8Array(bytes);
  const utf16 = first === 0xff && second === 0xfe ? "utf-16le" : first === 0xfe && second === 0xff ? "utf-16be" : null;
  const text = new TextDecoder(utf16 ?? "utf-8").decode(bytes);
  // Where other letters beyond ASCII could be read, it is UTF-8 with a byte gone wrong.
  return !utf16 && text.includes("\uFFFD") && !/[^\u0000-\u007F\uFFFD]/.test(text) ? new TextDecoder("windows-1252").decode(bytes) : text;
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
        body: { csv: csvText(await file.arrayBuffer()), ...(own ? { own } : {}) },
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
        <OwnWordsTick of={t("fileImport.title")} checked={own} onChange={setOwn} disabled={busy} />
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
