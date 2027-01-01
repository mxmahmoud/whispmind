import { useRef } from "react";
import { createPortal } from "react-dom";
import { useLocation, useMatch, useNavigate, useSearchParams } from "react-router-dom";
import { t } from "@whispmind/shared";
import { WithHelp } from "../components/HelpSign";
import { NewRoutineButton } from "./NewRoutineChooser";
import { RoutineEditor } from "./RoutineEditor";
import { RoutinesList, type OpenRoutine } from "./RoutinesList";

/** Whether nothing of the app lies behind the current entry of the history, so that Back would leave it. */
function atFirstEntry(key: string): boolean {
  // The router numbers its entries; the key of the first one is the fallback.
  const index = (window.history?.state as { idx?: unknown } | null)?.idx;
  return typeof index === "number" ? index === 0 : key === "default";
}

/**
 * The home of the caller's routines. The address says whether one is open over the list: /routines/new (with
 * ?starter=<id>) or /routines/<id>, so that Back closes it and a notification can link to it.
 */
export function RoutinesPage() {
  const navigate = useNavigate();
  const { key } = useLocation();
  const opened = useMatch("/routines/:routineId")?.params.routineId;
  const [search] = useSearchParams();

  const open: OpenRoutine = (id, starter, tab) =>
    void navigate(`/routines/${encodeURIComponent(id)}${starter ? `?starter=${encodeURIComponent(starter)}` : tab ? `?tab=${tab}` : ""}`);
  const close = () => (atFirstEntry(key) ? navigate("/routines", { replace: true }) : navigate(-1));
  // As things are when a run is answered, which is seconds after the button was pressed.
  const covered = useRef(false);
  covered.current = !!opened;
  const choosing = useRef(false);
  // "Run now" in the list: the routine opens with its history, at the new run. Not over something opened since: what
  // was typed there would be lost.
  const ran = (id: string, runId: string) => {
    if (!covered.current && !choosing.current) navigate(`/routines/${encodeURIComponent(id)}?tab=history&run=${encodeURIComponent(runId)}`);
  };

  return (
    // Room under the list: the assistant's round button must not cover the last row's switch.
    <div className="mx-auto max-w-3xl px-5 pt-8 pb-24 sm:px-8 sm:pt-12" data-routines-home>
      <div className="flex flex-wrap items-center gap-3">
        <WithHelp about={t("routine.nav.title")} more={t("routine.home.subtitle")} className="max-w-full grow">
          <h1 className="min-w-0 text-2xl font-bold [overflow-wrap:anywhere]">{t("routine.nav.title")}</h1>
        </WithHelp>
        <NewRoutineButton onOpen={open} choosing={choosing} />
      </div>
      <p className="mt-2 mb-6 text-sm text-neutral-500 dark:text-neutral-400">{t("routine.home.line")}</p>
      <RoutinesList onOpen={open} onRan={ran} />
      {opened &&
        // At the end of the page: the fade of a change of address would otherwise hold the overlay inside the content.
        createPortal(<RoutineEditor id={opened} starter={search.get("starter") ?? undefined} onClose={close} />, document.body)}
    </div>
  );
}
