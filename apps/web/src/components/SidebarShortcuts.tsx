import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { Bell, CalendarDays, ChevronDown, ChevronRight, Home, Inbox, Library, LayoutGrid, List, ListChecks, Share2, Waypoints } from "lucide-react";
import { t } from "@whispmind/shared";
import { useShortcutsFolded, useShortcutsStyle } from "../lib/shortcuts";

interface Shortcut {
  key: string;
  label: string;
  icon: ReactNode;
  /** A link, or an action when there is none. */
  to?: string;
  end?: boolean;
  run?: () => void;
  /** Count shown on it. */
  badge?: number;
  attrs?: Record<string, string>;
  /** Shown beside it in the list (the keyboard shortcut). */
  hint?: ReactNode;
}

const rowBase = "mx-2 mb-1 flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60";
const rowOn = "bg-neutral-200/70 font-medium text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100";
const rowOff = "text-neutral-600 dark:text-neutral-400";

/**
 * The sidebar's shortcuts under their own heading, which folds them away. They show as labelled rows, or as one row of
 * icons (44 px high, sharing the row's width, labelled for screen readers) that takes a fifth of the height; phones get
 * the icons unless a choice was made. Search stays above, always shown.
 */
export function SidebarShortcuts({
  guest,
  due,
  onCapture,
  captureHint,
  dailyNote,
}: {
  guest: boolean;
  due: number;
  onCapture: () => void;
  captureHint: ReactNode;
  /** "Today's note", once daily notes are turned on; null hides it. */
  dailyNote?: { run: () => void; hint: ReactNode } | null;
}) {
  const [style, setStyle] = useShortcutsStyle();
  const [folded, setFolded] = useShortcutsFolded();
  const items: Shortcut[] = [
    ...(guest ? [] : [{ key: "capture", label: t("inbox.capture"), icon: <Inbox size={16} />, run: onCapture, hint: captureHint, attrs: { "data-quick-capture-button": "" } }]),
    ...(guest || !dailyNote
      ? []
      : [{ key: "journal", label: t("journal.today"), icon: <CalendarDays size={16} />, run: dailyNote.run, hint: dailyNote.hint, attrs: { "data-daily-note-button": "" } }]),
    { key: "home", label: guest ? t("sidebar.shared") : t("home.title"), icon: guest ? <Share2 size={16} /> : <Home size={16} />, to: "/", end: true },
    { key: "reminders", label: t("reminders.title"), icon: <Bell size={16} />, to: "/reminders", badge: due, attrs: { "data-reminders-due": "" } },
    ...(guest
      ? []
      : [
          { key: "tasks", label: t("tasks.title"), icon: <ListChecks size={16} />, to: "/tasks" },
          { key: "pages", label: t("library.title"), icon: <Library size={16} />, to: "/pages" },
          { key: "graph", label: t("graph.title"), icon: <Waypoints size={16} />, to: "/graph" },
        ]),
  ];
  const icons = style === "icons";
  const Chevron = folded ? ChevronRight : ChevronDown;
  const switchLabel = icons ? t("sidebar.shortcutsList") : t("sidebar.shortcutsIcons");
  return (
    <div className="mb-1" data-sidebar-shortcuts={folded ? "folded" : style}>
      <div className="mx-2 flex items-center justify-between">
        <button
          onClick={() => setFolded(!folded)}
          aria-expanded={!folded}
          className="flex min-h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium uppercase tracking-wide text-neutral-500 hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60"
        >
          <Chevron size={12} /> {t("sidebar.shortcuts")}
        </button>
        {!folded && (
          <button
            onClick={() => setStyle(icons ? "list" : "icons")}
            title={switchLabel}
            aria-label={switchLabel}
            className="rounded-md p-2 text-neutral-500 hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60"
          >
            {icons ? <List size={14} /> : <LayoutGrid size={14} />}
          </button>
        )}
      </div>
      {!folded && icons && (
        <div className="mx-2 mb-1 flex gap-1">
          {items.map((s) => {
            const cls = (on: boolean) =>
              `relative flex h-11 min-w-0 flex-1 items-center justify-center rounded-md hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60 ${on ? rowOn : rowOff}`;
            const badge = s.badge ? (
              <span
                {...s.attrs}
                className="absolute top-0.5 right-0.5 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] font-semibold leading-4 text-white"
              >
                {s.badge}
              </span>
            ) : null;
            return s.to ? (
              <NavLink key={s.key} to={s.to} end={s.end} title={s.label} aria-label={s.label} className={({ isActive }) => cls(isActive)}>
                {s.icon}
                {badge}
              </NavLink>
            ) : (
              <button key={s.key} onClick={s.run} title={s.label} aria-label={s.label} className={cls(false)} {...s.attrs}>
                {s.icon}
              </button>
            );
          })}
        </div>
      )}
      {!folded &&
        !icons &&
        items.map((s) =>
          s.to ? (
            <NavLink key={s.key} to={s.to} end={s.end} className={({ isActive }) => `${rowBase} ${isActive ? rowOn : rowOff}`}>
              {s.icon} {s.label}
              {s.badge ? (
                <span {...s.attrs} className="ml-auto rounded-full bg-red-600 px-1.5 text-[11px] font-semibold leading-[18px] text-white">
                  {s.badge}
                </span>
              ) : null}
            </NavLink>
          ) : (
            <button key={s.key} onClick={s.run} className={`${rowBase} ${rowOff}`} {...s.attrs}>
              {s.icon} {s.label}
              {s.hint}
            </button>
          ),
        )}
    </div>
  );
}
