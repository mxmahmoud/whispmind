import { useRef, useState } from "react";
import { t, type DatabaseRow } from "@whispmind/shared";
import { Button, Modal, Select } from "../components/ui";
import { showAlert } from "../lib/confirm";
import { ApiError } from "../lib/api";
import { routineErrorText, useRunRoutine } from "./api";

/*
 * "Try it once": one run whose result waits for an OK, or for a message one that reaches only the person trying. The
 * control stands in one place at a time, which the editor picks: the status line where there is one, as while the routine
 * is not running by itself, else the "⋯" menu.
 */

/** Rows offered for a trial besides the one the server takes by itself: enough to find one that was just added. */
const ROWS_OFFERED = 50;

function RowDialog({
  rows,
  dated,
  onCancel,
  onStart,
}: {
  rows: readonly DatabaseRow[];
  dated: boolean;
  onCancel: () => void;
  onStart: (rowId?: string) => void;
}) {
  const [rowId, setRowId] = useState("");
  const newest = [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, ROWS_OFFERED);
  return (
    <Modal title={t("routine.trial.button")} onClose={onCancel}>
      <div className="space-y-3" data-routine-try-row>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">{t("routine.trial.note")}</p>
        <Select className="w-full max-md:min-h-11" aria-label={t("editor.row")} value={rowId} onChange={(e) => setRowId(e.target.value)}>
          <option value="">{t(dated ? "routine.trial.nextDate" : "routine.trial.changedLast")}</option>
          {newest.map((row) => (
            <option key={row.id} value={row.id}>
              {row.title || t("common.untitled")}
            </option>
          ))}
        </Select>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" className="max-md:min-h-11" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
          <Button type="button" className="max-md:min-h-11" onClick={() => onStart(rowId || undefined)} data-routine-try-start>
            {t("routine.trial.button")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** The button at the end of the status line. */
export function TrialButton({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      // As high as a finger on a phone, without making the line it stands in higher.
      className="shrink-0 whitespace-nowrap rounded-md px-2 text-sm font-medium text-blue-600 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-neutral-400/60 disabled:opacity-50 max-md:-my-1.5 max-md:min-h-11 dark:text-blue-400"
      data-routine-try
    >
      {t("routine.trial.button")}
    </button>
  );
}

/**
 * What the one trial control does. `offered` is the editor's to say (whose routine it is and what it does); a server
 * that answers that it has no trial takes the control away for that routine.
 */
export function useTrial({
  id,
  offered,
  rows,
  dated = false,
  dirty,
  save,
  started,
}: {
  id: string | null;
  offered: boolean;
  /** The rows to choose from, for a routine about rows; null for any other. */
  rows: readonly DatabaseRow[] | null;
  /** It is about a date: the server then takes the row whose date comes next, and else the one changed last. */
  dated?: boolean;
  dirty: boolean;
  /** Saves what was changed and leaves the routine on or off as it was; false when nothing was saved. */
  save: () => Promise<boolean>;
  started: (runId: string) => void;
}) {
  const run = useRunRoutine();
  const [refused, setRefused] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  // Two presses before the next drawing must not start two runs.
  const going = useRef(false);

  async function go(rowId?: string) {
    setAsking(false);
    if (!id || going.current) return;
    going.current = true;
    setPending(true);
    try {
      // What is tried is what is stored.
      if (dirty && !(await save())) return;
      const runId = await run.mutateAsync({ id, trial: true, rowId });
      if (runId) started(runId);
    } catch (error) {
      if (error instanceof ApiError && error.code === "no_trial") setRefused(id);
      void showAlert(routineErrorText(error));
    } finally {
      going.current = false;
      setPending(false);
    }
  }

  return {
    available: offered && !!id && refused !== id,
    pending,
    start: () => (rows ? setAsking(true) : void go()),
    dialog: asking && rows ? <RowDialog rows={rows} dated={dated} onCancel={() => setAsking(false)} onStart={(rowId) => void go(rowId)} /> : null,
  };
}
