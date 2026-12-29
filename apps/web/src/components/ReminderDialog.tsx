import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { REMINDER_TEXT_MAX, t, type Reminder } from "@whispmind/shared";
import { api } from "../lib/api";
import { focusIsLost, keepTab } from "../lib/dialogFocus";
import { useRefreshPages } from "../lib/queries";
import { fromInputValue, goesOffAt, laterPresets, reminderBody, reminderChange, remindersKey, timeKept, toInputValue, whenError, type LaterKey } from "../lib/reminders";
import { Popover } from "../database/Popover";
import { Button, CancelButton, Modal } from "./ui";

const inputClass =
  "w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900";
const chipClass = "rounded-full border border-neutral-300 px-2.5 py-1 text-xs hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800";

const PRESET_LABELS = { hour: "reminders.inHour", tomorrow: "reminders.tomorrow", nextWeek: "reminders.nextWeek" } as const satisfies Record<LaterKey, string>;

/** Quick choices (in an hour, tomorrow, next week) and a field for any other date and time. */
export function WhenPicker({ value, onChange, clearable }: { value: string; onChange: (value: string) => void; clearable?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-when-picker>
      {laterPresets().map((p) => (
        <button key={p.key} type="button" className={chipClass} onClick={() => onChange(toInputValue(p.at))}>
          {t(PRESET_LABELS[p.key])}
        </button>
      ))}
      <input
        type="datetime-local"
        value={value}
        aria-label={t("reminders.pickDate")}
        className={`${inputClass} max-w-[13.5rem] flex-none py-1`}
        onChange={(e) => onChange(e.target.value)}
      />
      {clearable && value && (
        <button
          type="button"
          className="rounded p-1 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          aria-label={t("common.remove")}
          title={t("common.remove")}
          onClick={() => onChange("")}
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}

/**
 * Adds a reminder: about a page (the text is optional then), or about a note of its own that goes to the inbox.
 * With `reminder`, changes one of the person's own instead.
 */
export function ReminderDialog({ pageId, reminder, onClose }: { pageId?: string; reminder?: Reminder; onClose: () => void }) {
  const qc = useQueryClient();
  const refreshPages = useRefreshPages();
  const [text, setText] = useState(reminder?.text ?? "");
  const [when, setWhen] = useState(toInputValue(reminder ? new Date(goesOffAt(reminder)) : laterPresets()[1]!.at));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const about = reminder?.pageId ?? pageId;
  const needsText = !about;

  async function submit() {
    if (saving) return;
    const at = fromInputValue(when);
    // A time already set is kept as it is, even when it has passed.
    const kept = !!reminder && timeKept(reminder, when);
    const problem = kept ? null : whenError(at);
    if (problem || !at) return setError(problem);
    if (needsText && !text.trim()) return setError(t("reminders.textNeeded"));
    setSaving(true);
    setError(null);
    try {
      if (reminder) await api(`/reminders/${reminder.id}`, { method: "PATCH", body: reminderChange(reminder, at, when, text) });
      else await api("/reminders", { method: "POST", body: reminderBody(at, text, pageId) });
      // A note of its own was made in the inbox.
      if (!reminder && !pageId) await refreshPages();
      await qc.invalidateQueries({ queryKey: remindersKey });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  }

  return (
    <Modal title={reminder ? t("reminders.edit") : pageId ? t("reminders.aboutPage") : t("reminders.new")} onClose={onClose}>
      <form
        data-reminder-form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="mb-3 block text-sm">
          <span className="mb-1 block font-medium text-neutral-700 dark:text-neutral-300">{t("reminders.what")}</span>
          <input
            value={text}
            maxLength={REMINDER_TEXT_MAX}
            autoFocus
            placeholder={about ? t("reminders.whatOptional") : t("reminders.whatPlaceholder")}
            className={inputClass}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
          />
        </label>
        <div className="mb-1 text-sm font-medium text-neutral-700 dark:text-neutral-300">{t("reminders.when")}</div>
        <WhenPicker
          value={when}
          onChange={(value) => {
            setWhen(value);
            setError(null);
          }}
        />
        {!about && <p className="mt-2 text-xs text-neutral-500">{t("reminders.inboxNote")}</p>}
        {error && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <CancelButton onClose={onClose} />
          <Button type="submit" disabled={saving}>
            {reminder ? t("common.save") : t("common.add")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** The entry of a menu a key leads to from entry `at` (-1: none of them), out of `count`; null for any other key. */
export function menuStep(key: string, at: number, count: number): number | null {
  if (!count) return null;
  if (key === "ArrowDown") return (at + 1) % count;
  if (key === "ArrowUp") return at <= 0 ? count - 1 : at - 1;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

const menuEntries = (menu: HTMLElement | null) => [...(menu?.querySelectorAll<HTMLElement>("[role='menuitem']") ?? [])];

/**
 * "Later": the choices of when, and a field for another date and time. `onPick` does the work; a time more than a year
 * ahead is refused here (the server does the same) when `limited`. The focus goes to the first choice, and back to
 * `anchor` when the menu closes.
 */
export function LaterMenu({
  anchor,
  onPick,
  onClose,
  limited = true,
  elsewhere,
}: {
  anchor: HTMLElement;
  onPick: (at: Date) => Promise<void> | void;
  onClose: () => void;
  limited?: boolean;
  /** What gets the focus when `anchor` is gone by then: the reminder has moved to another list. */
  elsewhere?: () => HTMLElement | null;
}) {
  const [custom, setCustom] = useState(false);
  const [when, setWhen] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const other = useRef(elsewhere);
  other.current = elsewhere;

  useEffect(() => {
    menuEntries(menu.current)[0]?.focus({ preventScroll: true });
    // Not when a click elsewhere, or what the choice did, has given the focus to something else.
    return () => {
      if (focusIsLost()) (anchor.isConnected ? anchor : other.current?.())?.focus();
    };
  }, [anchor]);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const list = menuEntries(menu.current);
    const at = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Tab") {
      // The menu is drawn at the end of the page. With the date field open, Tab goes round in it; else it closes the
      // menu and goes on from the button that opened it.
      if (custom) return keepTab(e, e.currentTarget);
      anchor.focus({ preventScroll: true });
      return onClose();
    }
    // In the date field, these keys are its own.
    const to = at < 0 ? null : menuStep(e.key, at, list.length);
    if (to === null) return;
    e.preventDefault();
    list[to]?.focus();
  }

  async function pick(at: Date | null) {
    const problem = whenError(at, limited);
    if (problem || !at) return setError(problem);
    setBusy(true);
    try {
      await onPick(at);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  const row = "flex w-full items-center rounded px-2 py-1.5 text-start hover:bg-neutral-100 disabled:opacity-50 max-md:min-h-11 dark:hover:bg-neutral-800";
  return (
    <Popover anchor={anchor} onClose={onClose} width={250}>
      <div ref={menu} role="menu" aria-label={t("reminders.later")} onKeyDown={onKeyDown} data-later-menu>
        {laterPresets().map((p) => (
          <button key={p.key} type="button" role="menuitem" tabIndex={custom ? 0 : -1} disabled={busy} className={row} onClick={() => void pick(p.at)}>
            {t(PRESET_LABELS[p.key])}
          </button>
        ))}
        {custom ? (
          <form
            className="flex flex-col gap-2 p-2"
            onSubmit={(e) => {
              e.preventDefault();
              void pick(fromInputValue(when));
            }}
          >
            <input
              type="datetime-local"
              autoFocus
              value={when}
              aria-label={t("reminders.pickDate")}
              className={inputClass}
              onChange={(e) => {
                setWhen(e.target.value);
                setError(null);
              }}
            />
            <Button type="submit" disabled={busy || !when}>
              {t("common.save")}
            </Button>
          </form>
        ) : (
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className={row}
            onClick={() => {
              setCustom(true);
              setError(null);
            }}
          >
            {t("reminders.pickDate")}
          </button>
        )}
        {error && <p className="px-2 py-1 text-xs text-red-600 dark:text-red-400">{error}</p>}
      </div>
    </Popover>
  );
}
