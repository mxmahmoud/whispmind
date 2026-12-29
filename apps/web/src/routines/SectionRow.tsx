import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { toTopOfBody } from "../buttons/StepParts";
import { useIsMobile } from "../lib/mobile";
import { useTight } from "./fit";
import { settle } from "./settle";
import { ROW, ROW_OPEN, ROW_PHONE } from "./sizes";

/**
 * One row of the routine's accordion. Closed, a single button that says what is set; open, its title stays and the
 * fields follow. Which row is open is the caller's to say, so that opening one closes the other.
 */
export function SectionRow({
  id,
  icon,
  title,
  value,
  brief = value,
  left,
  open,
  onToggle,
  children,
}: {
  id: string;
  icon: ReactNode;
  title: string;
  value: string;
  /** The same in fewer words, for where the whole value would be cut. */
  brief?: string;
  /** Something is still missing here: the value is shown in amber. */
  left?: boolean;
  open: boolean;
  onToggle: () => void;
  children?: ReactNode;
}) {
  const phone = useIsMobile();
  const region = useId();
  const row = useRef<HTMLDivElement>(null);
  const { ref: shownAt, tight } = useTight<HTMLSpanElement>(value, open);

  // An open row starts at the top of the overlay's body, so that as much of it as possible is in sight, also once fields
  // that load late give the body the height it lacked to bring the head up.
  useLayoutEffect(() => (open ? settle(row.current, toTopOfBody) : undefined), [open]);

  const valueClass = `truncate text-sm ${left ? "text-amber-700 dark:text-amber-400" : "text-neutral-500 dark:text-neutral-400"}`;
  const shown = !open && (
    <span ref={shownAt} className={`${valueClass} ${phone ? "" : "min-w-0 flex-1"}`} data-routine-value>
      {tight ? brief : value}
    </span>
  );
  const Chevron = open ? ChevronDown : ChevronRight;

  return (
    <div
      ref={row}
      data-routine-section={id}
      data-open={open ? "true" : "false"}
      className={open ? "rounded-lg border border-neutral-200 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800/40" : "group/row"}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? region : undefined}
        onClick={onToggle}
        style={{ height: open ? ROW_OPEN : phone ? ROW_PHONE : ROW }}
        className={`flex w-full items-center gap-3 px-3 text-start outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/60 focus-visible:ring-inset ${
          open ? "rounded-lg" : "border-t border-neutral-100 hover:bg-neutral-50 group-first/row:border-t-0 dark:border-neutral-800 dark:hover:bg-neutral-800/50"
        }`}
      >
        <span aria-hidden className="shrink-0 text-neutral-600 dark:text-neutral-400">
          {icon}
        </span>
        {phone ? (
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-medium">{title}</span>
            {shown}
          </span>
        ) : (
          <>
            <span className={`truncate text-sm font-medium ${open ? "min-w-0 flex-1" : "w-44 shrink-0"}`}>{title}</span>
            {shown}
          </>
        )}
        <Chevron size={16} aria-hidden className="shrink-0 text-neutral-400" />
      </button>
      {open && (
        <div id={region} className="px-3 pb-3">
          {children}
        </div>
      )}
    </div>
  );
}
