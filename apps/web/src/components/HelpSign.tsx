import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Info } from "lucide-react";
import { t } from "@whispmind/shared";
import { LEAVE_MS, REST_MS } from "../database/ColumnNote";
import { panelLeft, panelTop } from "../database/Popover";
import { dirFor, isRtl } from "../lib/direction";
import { forInputMethod } from "../lib/focus";

// Explanations longer than a line wait behind a small "i" after the name of what they explain.
//
// What stays in sight: one line of at most about 90 characters, where the setting can't be understood without it. And always, however long:
// - what leaves the server or goes to another service, and what costs money;
// - who can see or do something;
// - what can't be undone;
// - errors and states ("off because …"), and what an empty place says;
// - what somebody has to type exactly.
// When unsure: in sight. test/helpTexts.test.ts names what is behind the sign and what must not be.

/** Why the text is open: the mouse rests there, the keyboard's focus came, or it was pressed. The first goes with the mouse, the others stay. */
type Shown = "hover" | "focus" | "press";

/** Closes the one that is open: there is never a second one beside it. */
let closeOpen: (() => void) | null = null;

/**
 * The sign, and the text behind it, about what is called `about`. It opens when the mouse rests on it, when the keyboard comes to it and at
 * a press or a tap, and closes when they leave, at a press elsewhere and at Escape, which closes nothing else then.
 *
 * To a screen reader it is a button that says whether its text is open, and the text is its description: whoever comes to the button hears it
 * at once, without a press. The text follows the button on the page, so that its links are the next stop, and stays there while it is closed,
 * as a description has to be there before the focus comes. Not a tooltip: that must not hold a link. Not inside a <label> or a heading,
 * whose name it would become a part of: beside it (see WithHelp).
 */
export function HelpSign({ about, children }: { about: string; children: ReactNode }) {
  const id = useId();
  const [shown, setShown] = useState<Shown | null>(null);
  const open = shown !== null;
  const root = useRef<HTMLSpanElement>(null);
  const sign = useRef<HTMLButtonElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((next: Shown | null) => {
    clearTimeout(timer.current);
    setShown(next);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  useLayoutEffect(() => {
    const box = text.current;
    const by = sign.current;
    if (!open || !box || !by) return;
    const close = () => show(null);
    closeOpen?.();
    closeOpen = close;
    // In the browser's top layer nothing around it can cut it off, cover it or make it pale. Older browsers show it where it is.
    box.showPopover?.();
    /** Under the sign, or over it where there is more room, and never out of the window: it scrolls only where neither is enough. */
    const place = () => {
      const r = by.getBoundingClientRect();
      box.style.maxHeight = `${Math.max(r.top, window.innerHeight - r.bottom) - 12}px`;
      box.style.top = `${panelTop(r, box.offsetHeight, window.innerHeight)}px`;
      box.style.left = `${panelLeft(r, box.offsetWidth, window.innerWidth, "start", isRtl())}px`;
    };
    place();
    const onKey = (e: KeyboardEvent) => {
      // The focus stays on the sign, so that the arrow keys would scroll the page and never a text longer than the window.
      const step = e.key === "ArrowDown" ? 40 : e.key === "ArrowUp" ? -40 : 0;
      if (step && root.current?.contains(document.activeElement)) {
        const before = box.scrollTop;
        box.scrollTop += step;
        if (box.scrollTop !== before) e.preventDefault();
        return;
      }
      if (e.key !== "Escape" || forInputMethod(e)) return;
      // Only the text closes, not the dialog or the panel around it.
      e.preventDefault();
      e.stopPropagation();
      if (box.contains(document.activeElement)) by.focus({ preventScroll: true });
      close();
    };
    const onDown = (e: Event) => !root.current?.contains(e.target as Node) && close();
    // Scrolled out of sight, also in a part of the page that scrolls by itself, it takes its text along. It may not have come into sight
    // yet: the page scrolls smoothly to what the keyboard goes to.
    let seen = false;
    const inSight =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver((states) => {
            if (states.at(-1)!.isIntersecting) seen = true;
            else if (seen) close();
          });
    inSight?.observe(by);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("scroll", place, { capture: true, passive: true });
    window.addEventListener("resize", place);
    return () => {
      if (closeOpen === close) closeOpen = null;
      inSight?.disconnect();
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("scroll", place, { capture: true });
      window.removeEventListener("resize", place);
      box.hidePopover?.();
    };
  }, [open, show]);

  /** The mouse has some time on its way between the sign and the text. A finger has none: it comes and goes with each tap. */
  const rest = (e: { pointerType: string }, over: boolean) => {
    if (e.pointerType === "touch") return;
    clearTimeout(timer.current);
    if (over ? !open : shown === "hover") timer.current = setTimeout(() => setShown(over ? "hover" : null), over ? REST_MS : LEAVE_MS);
  };
  return (
    <span
      ref={root}
      // Positioned, so that no part of the sign lies under the line below it: a press there would turn the setting.
      className="relative inline-flex shrink-0 align-middle print:hidden"
      onPointerEnter={(e) => rest(e, true)}
      onPointerLeave={(e) => rest(e, false)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && show(null)}
    >
      <button
        ref={sign}
        type="button"
        aria-label={t("common.moreAbout", { name: about })}
        aria-expanded={open}
        aria-describedby={id}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && show("focus")}
        // Pressed while it is open under the mouse, it stays open once the mouse has gone.
        onClick={() => show(open && shown !== "hover" ? null : "press")}
        // 24 px for a mouse, 40 for a finger. The line it stands in doesn't grow.
        className="-my-0.5 inline-flex size-6 items-center justify-center rounded-full text-neutral-500 outline-none hover:bg-neutral-100 hover:text-neutral-800 focus-visible:ring-2 focus-visible:ring-blue-500/60 aria-expanded:text-neutral-800 touch:-my-2.5 touch:-ms-2 touch:size-10 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-200 dark:aria-expanded:text-neutral-200"
        data-help-sign
      >
        <Info size={15} aria-hidden />
      </button>
      <span
        ref={text}
        id={id}
        popover="manual"
        hidden={!open}
        // Takes the focus from the sign when it is pressed, so that its words can be marked.
        tabIndex={-1}
        onPointerDown={() => show("press")}
        className="nt-fade fixed inset-auto z-50 m-0 block w-max max-w-[min(20rem,calc(100vw-16px))] cursor-auto overflow-y-auto overscroll-contain rounded-lg border border-neutral-200 bg-white px-3 py-2 text-start text-sm font-normal whitespace-normal text-neutral-700 shadow-lg outline-none select-text [overflow-wrap:anywhere] dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
        data-help-text
      >
        {children}
      </span>
    </span>
  );
}

/** A title or the name of a field, and the sign after it. Without `more` there is none. */
export function WithHelp({ about, more, className = "", children }: { about: string; more?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={`flex items-center gap-1 ${className}`}>
      {children}
      {more && <HelpSign about={about}>{more}</HelpSign>}
    </div>
  );
}

/** A line of text, and the sign after its last word, which goes to the next line with it: for a text that belongs to no title or name. */
export function LineWithHelp({ about, text, more }: { about: string; text: string; more: ReactNode }) {
  const last = text.lastIndexOf(" ") + 1;
  return (
    <>
      {text.slice(0, last)}
      <span className="whitespace-nowrap">
        {text.slice(last)} <HelpSign about={about}>{more}</HelpSign>
      </span>
    </>
  );
}

/**
 * A setting that is on or off: its name, a line on what it does, and the rest behind the sign. A press on the name or on the line turns it.
 * `small`: the line in small letters. `plain`: the name no bolder than the text around it.
 */
export function CheckSetting({
  label,
  help,
  more,
  small,
  plain,
  className = "",
  ...input
}: Omit<ComponentProps<"input">, "type" | "id"> & { label: string; help?: ReactNode; more?: ReactNode; small?: boolean; plain?: boolean }) {
  const id = useId();
  return (
    <div className={`flex items-start gap-2 text-sm ${className}`}>
      <input
        id={id}
        type="checkbox"
        aria-labelledby={`${id}-name`}
        aria-describedby={help ? `${id}-help` : undefined}
        className={small ? "mt-0.5 h-4 w-4 shrink-0 accent-blue-600" : "mt-0.5 shrink-0"}
        {...input}
      />
      <div className="min-w-0">
        <WithHelp about={label} more={more}>
          <label id={`${id}-name`} htmlFor={id} dir={dirFor(label)} className={plain ? "" : "font-medium"}>
            {label}
          </label>
        </WithHelp>
        {help && (
          <label id={`${id}-help`} htmlFor={id} className={`block text-neutral-500 ${small ? "mt-0.5 text-xs" : ""}`}>
            {help}
          </label>
        )}
      </div>
    </div>
  );
}
