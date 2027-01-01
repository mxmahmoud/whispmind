import { useRef, useState, type KeyboardEvent } from "react";
import { RotateCcw } from "lucide-react";
import { DEFAULT_SHORTCUTS, isReservedShortcut, resolveShortcuts, sameShortcut, SHORTCUT_IDS, t, type PublicUser, type ShortcutId, type Shortcuts } from "@whispmind/shared";
import { api } from "../lib/api";
import { forInputMethod } from "../lib/focus";
import { fromPress, keysText } from "../lib/hotkeys";
import { controlKey, isMac } from "../lib/keys";
import { ErrorText } from "./ui";

const NAMES: Record<ShortcutId, () => string> = {
  search: () => t("search.button"),
  sidebar: () => t("shortcuts.sidebar"),
  journal: () => t("journal.today"),
  capture: () => t("inbox.capture"),
};
/** Keys that are only held for another one. */
const HELD = ["Control", "Alt", "Shift", "Meta", "AltGraph", "CapsLock"];

/** The keyboard shortcuts of the whole app: a press on the keys of one, and then the new ones. */
export function ShortcutSettings({ user, onSaved }: { user: PublicUser; onSaved: (user: PublicUser) => void }) {
  const [waiting, setWaiting] = useState<ShortcutId | null>(null);
  const [error, setError] = useState<unknown>(null);
  const shortcuts = resolveShortcuts(user.shortcuts);
  // Those of the last answer may be on their way while the next one is chosen.
  const chosen = useRef<Shortcuts>({});
  const shown = SHORTCUT_IDS.filter((id) => (id === "journal" ? user.dailyNotes && user.role !== "guest" : id === "capture" ? user.role !== "guest" : true));

  async function give(id: ShortcutId, keys: string) {
    setWaiting(null);
    const other = keys && SHORTCUT_IDS.find((one) => one !== id && sameShortcut(shortcuts[one], keys));
    if (other) return setError(t("shortcuts.taken", { keys: keysText(keys), name: NAMES[other]() }));
    setError(null);
    chosen.current = { ...user.shortcuts, ...chosen.current, [id]: keys };
    try {
      onSaved((await api<{ user: PublicUser }>("/auth/me", { method: "PATCH", body: { shortcuts: chosen.current } })).user);
    } catch (err) {
      setError(err);
    }
    chosen.current = {};
  }

  /** A key pressed for the new shortcut: it is no shortcut of the app meanwhile, as the app doesn't hear of it. */
  function onKeyDown(id: ShortcutId, e: KeyboardEvent) {
    if (forInputMethod(e.nativeEvent)) return;
    const alone = !e.ctrlKey && !e.metaKey && !e.altKey;
    if (e.key === "Tab" && alone) return setWaiting(null);
    e.preventDefault();
    e.stopPropagation();
    if (HELD.includes(e.key) || e.repeat) return;
    if (e.key === "Escape") return setWaiting(null);
    if (alone && (e.key === "Delete" || e.key === "Backspace")) return void give(id, "");
    const keys = fromPress(e.nativeEvent);
    if (!keys) return setError(t("shortcuts.invalid", { keys: isMac() ? "⌘ / ⌃ / ⌥" : `${controlKey()} / Alt` }));
    if (isReservedShortcut(keys)) return setError(t("shortcuts.reserved", { keys: keysText(keys) }));
    void give(id, keys);
  }

  return (
    <div className="space-y-2">
      <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
        {shown.map((id) => {
          const keys = keysText(shortcuts[id]) || t("shortcuts.none");
          const usual = keysText(DEFAULT_SHORTCUTS[id]);
          return (
            <li key={id} className="flex min-h-11 items-center gap-2 py-1.5 text-sm" data-shortcut={id}>
              <span className="min-w-0 flex-1">{NAMES[id]()}</span>
              {!sameShortcut(shortcuts[id], DEFAULT_SHORTCUTS[id]) && (
                <button
                  type="button"
                  onClick={() => void give(id, DEFAULT_SHORTCUTS[id])}
                  title={t("shortcuts.reset", { keys: usual })}
                  aria-label={t("shortcuts.reset", { keys: usual })}
                  className="rounded p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                  data-shortcut-reset
                >
                  <RotateCcw size={14} />
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  // Safari gives a button no focus by itself, and the keys would go elsewhere.
                  e.currentTarget.focus();
                  setError(null);
                  setWaiting(waiting === id ? null : id);
                }}
                onKeyDown={waiting === id ? (e) => onKeyDown(id, e) : undefined}
                onBlur={() => waiting === id && setWaiting(null)}
                aria-label={t("common.labelled", { label: NAMES[id](), value: waiting === id ? t("shortcuts.press") : keys })}
                className={`min-w-28 rounded-md border px-2.5 py-1 text-center ${waiting === id ? "border-blue-500 text-blue-600 dark:text-blue-400" : `border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 ${shortcuts[id] ? "" : "text-neutral-500"}`}`}
                data-shortcut-keys
              >
                {waiting === id ? t("shortcuts.press") : <bdi>{keys}</bdi>}
              </button>
            </li>
          );
        })}
      </ul>
      {waiting && <p className="text-xs text-neutral-500">{t("shortcuts.hint")}</p>}
      <div role="alert">
        <ErrorText error={error} />
      </div>
    </div>
  );
}
