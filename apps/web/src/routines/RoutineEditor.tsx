import { Bell, Clock, Eye, Inbox, List, SlidersHorizontal } from "lucide-react";
import { t } from "@whispmind/shared";
import { Button } from "../components/ui";
import { Overlay, useOverlayClose } from "./Overlay";
import { SectionRow } from "./SectionRow";
import { SENTENCE_LINE, SENTENCE_LINES, SENTENCE_LINES_PHONE } from "./sizes";
import { useIsMobile } from "../lib/mobile";

const ROWS = [
  ["when", Clock],
  ["what", List],
  ["read", Eye],
  ["result", Inbox],
  ["told", Bell],
  ["more", SlidersHorizontal],
] as const;

function Cancel({ onClose }: { onClose: () => void }) {
  const close = useOverlayClose(onClose);
  return (
    <Button type="button" variant="ghost" onClick={close} data-routine-cancel>
      {t("common.cancel")}
    </Button>
  );
}

/**
 * One routine, opened over the list. So far only its frame, with empty places for the name, the sentence and the rows:
 * enough to open it and to measure it.
 */
export function RoutineEditor({
  id,
  onClose,
  onBack,
}: {
  id: string | "new";
  /** The database a new routine is made for. */
  databaseId?: string;
  /** The ready-made start a new routine is made from. */
  starter?: string;
  onClose: () => void;
  /** Back to the list the routine was opened from, where that list is in the same dialog. */
  onBack?: () => void;
}) {
  const phone = useIsMobile();
  return (
    <Overlay
      title={t("automation.name")}
      onClose={onClose}
      onBack={onBack}
      attributes={{ "data-routine-editor": id }}
      bar={
        <input
          className="h-10 w-full min-w-0 rounded-md border border-neutral-300 bg-white px-3 text-sm outline-none focus:border-neutral-500 dark:border-neutral-700 dark:bg-neutral-800"
          aria-label={t("automation.name")}
          placeholder={t("automation.name")}
          data-routine-name
        />
      }
      header={<div style={{ height: SENTENCE_LINE * (phone ? SENTENCE_LINES_PHONE : SENTENCE_LINES) }} data-routine-summary />}
      footer={
        <>
          <Cancel onClose={onClose} />
          <Button type="button" disabled data-routine-save>
            {t("common.save")}
          </Button>
        </>
      }
    >
      {ROWS.map(([section, Icon]) => (
        <SectionRow key={section} id={section} icon={<Icon size={16} />} title="" value="" open={false} onToggle={() => {}} />
      ))}
    </Overlay>
  );
}
