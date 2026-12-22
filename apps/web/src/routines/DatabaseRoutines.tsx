import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { t } from "@whispmind/shared";
import { Button } from "../components/ui";
import type { EditorTab } from "./EditorHeader";
import { NewRoutineButton } from "./NewRoutineChooser";
import { Overlay, useOverlayClose } from "./Overlay";
import { RoutineEditor } from "./RoutineEditor";
import { RoutinesList, type OpenRoutine } from "./RoutinesList";

/** What is open over the list: a saved routine, or a new one with its ready-made start. */
interface Opened {
  id: string;
  starter?: string;
  /** A run that was just started from the list: the history opens at it. */
  run?: string;
  tab?: EditorTab;
}

function Close({ onClose }: { onClose: () => void }) {
  const close = useOverlayClose(onClose);
  return (
    <Button type="button" variant="ghost" onClick={close}>
      {t("common.close")}
    </Button>
  );
}

/**
 * The routines of one database, opened from its view bar: the list, and in its place the routine that was chosen, with
 * the way back in its bar, which Escape and the browser's Back take too. The page's address stays the database's.
 */
export function DatabaseRoutines({
  databaseId,
  canAdd,
  onClose,
}: {
  databaseId: string;
  /** They may add a routine to it, which its editors may. Someone who only reads it is shown its routines alone. */
  canAdd: boolean;
  onClose: () => void;
}) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const open: OpenRoutine = (id, starter, tab) => setOpened({ id, starter, tab });
  const choosing = useRef(false);

  // At the end of the page, over whatever scrolls or fades in the database.
  return createPortal(
    opened ? (
      <RoutineEditor
        key={opened.id}
        id={opened.id}
        databaseId={databaseId}
        starter={opened.starter}
        run={opened.run}
        tab={opened.tab}
        onClose={onClose}
        onBack={() => setOpened(null)}
      />
    ) : (
      <Overlay
        title={t("routine.nav.title")}
        onClose={onClose}
        attributes={{ "data-database-routines": databaseId }}
        bar={
          <>
            <h2 className="min-w-0 flex-1 truncate text-base font-semibold">{t("routine.nav.title")}</h2>
            {canAdd && <NewRoutineButton onOpen={open} choosing={choosing} />}
          </>
        }
        footer={<Close onClose={onClose} />}
      >
        <div className="px-2 py-2">
          <RoutinesList
            databaseId={databaseId}
            canAdd={canAdd}
            onOpen={open}
            // A late answer must not take the choice of a new routine away.
            onRan={(id, run) => {
              if (!choosing.current) setOpened({ id, run });
            }}
          />
        </div>
      </Overlay>
    ),
    document.body,
  );
}
